import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER } from '../stablecoins';
vi.mock('server-only', () => ({}));
const TOK = 'a'.repeat(64);
process.env.XUMM_API_KEY = 'test-key';
process.env.XUMM_API_SECRET = 'test-secret';

// ---- session + DB fakes ----
let sessionWallet: string | null = null;
vi.mock('../session', async (orig) => ({
  ...(await orig<typeof import('../session')>()),
  readSession: async () => (sessionWallet ? { wallet: sessionWallet, sid: 's', iat: 0, exp: 0 } : null),
  assertSameOrigin: () => {},
}));

type Row = Record<string, any>;
let invoices: Row[] = [];
const dbCalls: string[] = [];
function q(table: string) {
  const f: ((r: Row) => boolean)[] = [];
  const api: any = {
    select: () => api,
    eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), api),
    maybeSingle: async () => ({ data: (table === 'invoices' ? invoices : []).find((r) => f.every((g) => g(r))) ?? null, error: null }),
  };
  return api;
}
vi.mock('../supabase-admin', () => ({
  getSupabaseAdmin: () => ({ from: (t: string) => (dbCalls.push(t), q(t)) }),
}));

const create = vi.fn(async (p: any) => ({ uuid: 'u1', next: { always: 'x' }, refs: {}, _p: p }));
vi.mock('xumm-sdk', () => ({ XummSdk: class { payload = { create }; } }));
const marks: string[] = [];
let rlOk = true;
vi.mock('@/lib/auth-store', () => ({
  AuthStoreUnavailable: class extends Error {},
  clientIp: () => '1.2.3.4',
  consumeAttempt: vi.fn(async () => ({ ok: rlOk, retryAfterSec: rlOk ? 0 : 1800 })),
  hasRecentKey: async (k: string) => marks.includes(k),
  markKey: async (k: string) => void marks.push(k),
}));
let xrpUsd: number | null = 2;
vi.mock('@/lib/xrp-price', () => ({
  getXrpUsd: async () => xrpUsd,
  getXrpUsdAtLedger: async () => null,
  getXrpQuoteEligibility: async () =>
    xrpUsd != null && xrpUsd > 0
      ? { ok: true as const, price: xrpUsd }
      : { ok: false as const, reason: 'rpc_error' as const },
}));
vi.mock('@/lib/constants', async () => {
  const m = await import('../constants');
  return { ...m, PLATFORM_FEE_RECEIVER: 'rFeeReceiverXXXXXXXXXXXXXXXXXXXX' };
});

import { getOwnedInvoice, getPayableInvoice } from '../dal/invoices';
import { requireWallet } from '../dal/core';
import { feeQuote, invoiceQuote, rowSubtotal, checkAmounts } from '../dal/pay-math';
import { LEGACY_DEMO_WALLET_ADDRESS } from '../demo';

const A = 'rAliceAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const B = 'rBobBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const post = (url: string, body: unknown) =>
  new Request(`https://www.ursadefi.com${url}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://www.ursadefi.com' },
    body: JSON.stringify(body),
  }) as any;

beforeEach(() => {
  sessionWallet = null;
  dbCalls.length = 0;
  create.mockClear();
  marks.length = 0;
  rlOk = true;
  xrpUsd = 2;
  invoices = [
    { id: 'INV-FEE', wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 100 }], total: 100.5, receiver: A, status: 'paid_fee_due' },
    { id: 'INV-A', wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 100 }], total: 100.5, xrp_amount: 50, receiver: A, status: 'sent' },
    { id: 'INV-B', wallet_address: B, pay_token: TOK, items: [{ qty: 1, price: 40 }], total: 40.2, receiver: B, status: 'sent' },
    { id: 'INV-SMALL-FEE', wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 10 }], total: 10.05, receiver: A, status: 'paid_fee_due' },
    { id: 'INV-SMALL', wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 10 }], total: 10.05, receiver: A, status: 'sent' },
  ];
});

describe('DAL ownership scoping', () => {
  it('rejects unauthenticated', async () => {
    await expect(getOwnedInvoice('INV-A')).rejects.toMatchObject({ status: 401 });
    expect(dbCalls).toEqual([]);
  });
  it('returns own invoice', async () => {
    sessionWallet = A;
    const r = await getOwnedInvoice('INV-A');
    expect(r.wallet).toBe(A);
    expect(r.row.id).toBe('INV-A');
  });
  it("denies another wallet's invoice", async () => {
    sessionWallet = A;
    await expect(getOwnedInvoice('INV-B')).rejects.toMatchObject({ status: 404 });
  });
  it('demo wallet never touches the DB', async () => {
    sessionWallet = LEGACY_DEMO_WALLET_ADDRESS;
    await expect(requireWallet()).rejects.toMatchObject({ status: 403 });
    await expect(getOwnedInvoice('INV-A')).rejects.toMatchObject({ status: 403 });
    expect(dbCalls).toEqual([]);
  });
  it('payable lookup needs id AND the pay token', async () => {
    const r = await getPayableInvoice('INV-B', TOK);
    expect(r.wallet_address).toBe(B);
    expect((r as any).pay_token).toBeUndefined(); // never returned to the payer path
    await expect(getPayableInvoice('nope', TOK)).rejects.toMatchObject({ status: 404 });
    await expect(getPayableInvoice('INV-B', undefined)).rejects.toMatchObject({ status: 404 });
    await expect(getPayableInvoice('INV-B', 'b'.repeat(64))).rejects.toMatchObject({ status: 404 });
    await expect(getPayableInvoice('INV-B', 'a'.repeat(63))).rejects.toMatchObject({ status: 404 });
  });
});

describe('pay-math', () => {
  it('subtotal from items, fallback total/1.005', () => {
    expect(rowSubtotal(invoices[1] as any)).toBe(100);
    expect(rowSubtotal({ id: 'x', wallet_address: A, total: 50.25 })).toBe(50);
  });
  it('platform fee quote, $25 minimum', () => {
    const q = feeQuote(invoices.find((i) => i.id === 'INV-FEE') as any);
    expect(q.ok && q.feeUsd).toBe(0.5);
    expect(feeQuote({ ...invoices[3], status: 'paid_fee_due' } as any).ok).toBe(false);
    expect(feeQuote({ ...invoices[0], status: 'burned' } as any).ok).toBe(false);
  });
  it('invoice quote uses stored destination/total', () => {
    const q = invoiceQuote(invoices[2] as any);
    expect(q.ok && q.destination).toBe(B);
    expect(q.ok && q.total).toBe(40.2);
    expect(invoiceQuote({ ...invoices[2], status: 'paid' } as any).ok).toBe(false);
  });
});

describe('pay routes use server-loaded amounts', () => {
  it('pay-fee: 401 without session', async () => {
    const { POST } = await import('../../app/api/xaman/pay-fee/route');
    const res = await POST(post('/api/xaman/pay-fee', { invoice: { id: 'INV-A', subtotal: 1e6 } }));
    expect(res.status).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });
  it("pay-fee: other wallet's invoice denied", async () => {
    sessionWallet = A;
    const { POST } = await import('../../app/api/xaman/pay-fee/route');
    const res = await POST(post('/api/xaman/pay-fee', { invoice: { id: 'INV-B' } }));
    expect(res.status).toBe(404);
  });
  it('pay-fee: ignores body amounts and wallet', async () => {
    sessionWallet = A;
    const { POST } = await import('../../app/api/xaman/pay-fee/route');
    const res = await POST(
      post('/api/xaman/pay-fee', { invoice: { id: 'INV-FEE', subtotal: 1, total: 1, user_id: B, currency: 'RLUSD' } }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).feeUsd).toBe(0.5);
    const memo = JSON.stringify(create.mock.calls[0][0]);
    expect(memo).not.toContain(Buffer.from(B).toString('hex').toUpperCase().slice(0, 20));
  });
  it('pay-fee: USDC, junk or missing feeAsset means RLUSD for the DB-quoted fee', async () => {
    sessionWallet = A;
    const { POST } = await import('../../app/api/xaman/pay-fee/route');
    for (const extra of [{ feeAsset: 'USDC' }, { feeAsset: 'DOGE' }, { feeAsset: 42 }, {}, { invoice: { id: 'INV-FEE', currency: 'XRP', settlementAsset: 'USDC' } }]) {
      create.mockClear();
      const res = await POST(post('/api/xaman/pay-fee', { invoice: { id: 'INV-FEE', currency: 'USDC' }, ...extra }));
      expect(res.status).toBe(200);
      const call = create.mock.calls[0][0];
      expect(call.txjson.Amount).toMatchObject({ currency: RLUSD_CURRENCY_HEX, issuer: RLUSD_ISSUER });
      expect(Number(call.txjson.Amount.value)).toBe(0.5);
      expect(call.custom_meta.blob).toMatchObject({ kind: 'platform-fee', invoiceId: 'INV-FEE', asset: 'RLUSD', feeCents: 50 });
    }
  });
  it('pay-fee: XRP is priced on the server from the stored fee; body amounts ignored', async () => {
    sessionWallet = A;
    xrpUsd = 0.5;
    const { POST } = await import('../../app/api/xaman/pay-fee/route');
    const res = await POST(post('/api/xaman/pay-fee', { feeAsset: 'xrp', amount: '1', drops: 1, invoice: { id: 'INV-FEE', subtotal: 1e6, feeUsd: 0.01 } }));
    expect(res.status).toBe(200);
    const call = create.mock.calls[0][0];
    expect(call.txjson.Amount).toBe('1000000'); // $0.50 fee / $0.50 = 1 XRP
    expect(call.txjson.Destination).not.toBe(A);
    expect(call.custom_meta.blob).toMatchObject({ asset: 'XRP', drops: 1_000_000, feeCents: 50 });
    expect(Math.abs(call.custom_meta.blob.quotedAt - Date.now())).toBeLessThan(5000);
    expect(call.options.expire).toBe(10);
    expect((await res.json()).feeXrp).toBe(1);
  });
  it('pay-fee: $25 minimum enforced from DB row', async () => {
    sessionWallet = A;
    const { POST } = await import('../../app/api/xaman/pay-fee/route');
    const res = await POST(post('/api/xaman/pay-fee', { invoice: { id: 'INV-SMALL-FEE', subtotal: 1000 } }));
    expect(res.status).toBe(400);
  });
  it('pay-invoice: destination and amount from DB', async () => {
    const { POST } = await import('../../app/api/xaman/pay-invoice/route');
    const res = await POST(
      post('/api/xaman/pay-invoice', { invoiceId: 'INV-B', payToken: TOK, destination: 'rEvilXXXXXXXXXXXXXXXXXXXXXXXXXXX', amount: 0.01, assetId: 'RLUSD' }),
    );
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.destination).toBe(B);
    expect(j.amount).toBe(40.2);
    expect(create.mock.calls[0][0].txjson.Destination).toBe(B);
  });
  it('pay-invoice: unknown invoice 404', async () => {
    const { POST } = await import('../../app/api/xaman/pay-invoice/route');
    const res = await POST(post('/api/xaman/pay-invoice', { invoiceId: 'nope', payToken: TOK, amount: 100, destination: B }));
    expect(res.status).toBe(404);
  });
  it('pay-invoice: paid_fee_due and other non-payable statuses refused', async () => {
    const { POST } = await import('../../app/api/xaman/pay-invoice/route');
    for (const status of ['paid_fee_due', 'paid', 'settled', 'minted', 'burned', 'cancelled', 'weird']) {
      invoices[2].status = status;
      const res = await POST(post('/api/xaman/pay-invoice', { invoiceId: 'INV-B', payToken: TOK, assetId: 'RLUSD' }));
      expect(res.status, status).toBe(409);
    }
    expect(create).not.toHaveBeenCalled();
  });
  it('pay-invoice: bad origin 403, rate limited 429', async () => {
    const { POST } = await import('../../app/api/xaman/pay-invoice/route');
    const evil = new Request('https://www.ursadefi.com/api/xaman/pay-invoice', {
      method: 'POST', headers: { origin: 'https://evil.example' }, body: '{}',
    }) as any;
    const m = await import('../session');
    const spy = vi.spyOn(m, 'assertSameOrigin');
    spy.mockImplementationOnce(() => { throw new m.OriginError(); });
    expect((await POST(evil)).status).toBe(403);
    rlOk = false;
    expect((await POST(post('/api/xaman/pay-invoice', { invoiceId: 'INV-B', payToken: TOK }))).status).toBe(429);
    expect(create).not.toHaveBeenCalled();
  });
  it('pay-invoice: second payload while one is open is refused (409)', async () => {
    const { POST } = await import('../../app/api/xaman/pay-invoice/route');
    expect((await POST(post('/api/xaman/pay-invoice', { invoiceId: 'INV-B', payToken: TOK }))).status).toBe(200);
    expect((await POST(post('/api/xaman/pay-invoice', { invoiceId: 'INV-B', payToken: TOK }))).status).toBe(409);
    expect(create).toHaveBeenCalledTimes(1);
  });
  it('pay-invoice: XRP is a live 5-minute quote in exact drops from the stored total; no price -> 409', async () => {
    const { POST } = await import('../../app/api/xaman/pay-invoice/route');
    create.mockClear();
    // INV-A: total $100.5, price $2 -> 50.25 XRP exactly; stored xrp_amount and body amounts are ignored.
    let res = await POST(post('/api/xaman/pay-invoice', { invoiceId: 'INV-A', payToken: TOK, assetId: 'XRP', amount: 1, drops: 1 }));
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.amount).toBe(50.25);
    expect(j.drops).toBe(50_250_000);
    expect(j.rate).toBe(2);
    expect(j.rateSource).toBe('xrpl-amm-book');
    const call = create.mock.calls[0][0];
    expect(call.txjson.Amount).toBe('50250000');
    expect(call.options.expire).toBe(5);
    const blob = call.custom_meta.blob;
    expect(blob).toMatchObject({ kind: 'invoice-xrp', invoiceId: 'INV-A', totalCents: 10050, drops: 50_250_000, rate: 2, source: 'xrpl-amm-book' });
    expect(blob.expiresAt - blob.createdAt).toBe(5 * 60_000);
    marks.length = 0;
    xrpUsd = 3; // 100.5 / 3 = 33.5 exactly -> 33500000 drops
    res = await POST(post('/api/xaman/pay-invoice', { invoiceId: 'INV-A', payToken: TOK, assetId: 'XRP' }));
    expect((await res.json()).drops).toBe(33_500_000);
    marks.length = 0;
    xrpUsd = null;
    res = await POST(post('/api/xaman/pay-invoice', { invoiceId: 'INV-A', payToken: TOK, assetId: 'XRP' }));
    expect(res.status).toBe(409);
  });
  it('pay-invoice: RLUSD has no XRP quote blob', async () => {
    const { POST } = await import('../../app/api/xaman/pay-invoice/route');
    create.mockClear();
    const res = await POST(post('/api/xaman/pay-invoice', { invoiceId: 'INV-A', payToken: TOK, assetId: 'RLUSD' }));
    expect(res.status).toBe(200);
    expect(create.mock.calls[0][0].custom_meta).toBeUndefined();
  });
  it('pay-invoice: USDC and other non-settlement assets are refused (422)', async () => {
    const { POST } = await import('../../app/api/xaman/pay-invoice/route');
    create.mockClear();
    for (const assetId of ['USDC', 'DOGE', 'BTC']) {
      const res = await POST(post('/api/xaman/pay-invoice', { invoiceId: 'INV-A', payToken: TOK, assetId }));
      expect(res.status, assetId).toBe(422);
      const j = await res.json();
      expect(j.error).toMatch(/USDC is no longer accepted|RLUSD/i);
    }
    expect(create).not.toHaveBeenCalled();
  });
  it('pay-fee: XRP with no fresh price is refused with a clear error', async () => {
    sessionWallet = A;
    xrpUsd = null;
    const { POST } = await import('../../app/api/xaman/pay-fee/route');
    const res = await POST(post('/api/xaman/pay-fee', { feeAsset: 'XRP', invoice: { id: 'INV-FEE' } }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/XRP price is unavailable/);
    expect(create).not.toHaveBeenCalled();
  });
  it('pay-fee: status checked', async () => {
    sessionWallet = A;
    const { POST } = await import('../../app/api/xaman/pay-fee/route');
    const res = await POST(post('/api/xaman/pay-fee', { invoice: { id: 'INV-A' } })); // status 'sent'
    expect(res.status).toBe(409);
  });
});

describe('amount integrity', () => {
  const base = { id: 'x', wallet_address: A, receiver: A, status: 'sent' };
  it('rejects negative / non-finite items', () => {
    expect(checkAmounts({ ...base, items: [{ qty: 1, price: 200 }, { qty: 1, price: -100 }], total: 101 }).ok).toBe(false);
    expect(checkAmounts({ ...base, items: [{ qty: -1, price: 100 }], total: 101 }).ok).toBe(false);
    expect(checkAmounts({ ...base, items: [{ qty: 1, price: NaN }], total: 101 }).ok).toBe(false);
    expect(checkAmounts({ ...base, items: [], total: 101 }).ok).toBe(false);
  });
  it('total must equal subtotal + platform fee exactly, in integer cents', () => {
    expect(checkAmounts({ ...base, items: [{ qty: 1, price: 100 }], total: 0.01 }).ok).toBe(false);
    expect(checkAmounts({ ...base, items: [{ qty: 1, price: 100 }], total: 100.5 })).toMatchObject({ ok: true, subtotalCents: 10000, feeCents: 50, totalCents: 10050 });
    expect(checkAmounts({ ...base, items: [{ qty: 1, price: 100 }], total: 100.51 }).ok).toBe(false);
    expect(checkAmounts({ ...base, items: [{ qty: 1, price: 100 }], total: '100.50' }).ok).toBe(true);
    // float traps: 0.1 + 0.2 style sums are exact in cents
    expect(checkAmounts({ ...base, items: [{ qty: 3, price: 10.1 }, { qty: 1, price: 0.2 }], total: 30.65 }).ok).toBe(true); // 3 x 10.10 + 0.20 = 30.50, fee 0.15
  });
  it('sub-cent prices and non-finite values are refused', () => {
    expect(checkAmounts({ ...base, items: [{ qty: 1, price: 100.005 }], total: 100.51 }).ok).toBe(false);
    expect(checkAmounts({ ...base, items: [{ qty: 1, price: Infinity }], total: 101 }).ok).toBe(false);
    expect(checkAmounts({ ...base, items: [{ qty: -1, price: 100 }], total: 101 }).ok).toBe(false);
    expect(checkAmounts({ ...base, items: [{ qty: 1, price: 100 }], total: 'abc' }).ok).toBe(false);
  });

});
