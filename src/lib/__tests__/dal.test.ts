import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('server-only', () => ({}));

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
vi.mock('@/lib/constants', async () => {
  const m = await import('../constants');
  return { ...m, PLATFORM_FEE_RECEIVER: 'rFeeReceiverXXXXXXXXXXXXXXXXXXXX' };
});

import { getOwnedInvoice, getPayableInvoice } from '../dal/invoices';
import { requireWallet } from '../dal/core';
import { feeQuote, invoiceQuote, rowSubtotal } from '../dal/pay-math';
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
  invoices = [
    { id: 'INV-A', wallet_address: A, items: [{ qty: 1, price: 100 }], total: 101, xrp_amount: 50, receiver: A, status: 'sent' },
    { id: 'INV-B', wallet_address: B, items: [{ qty: 1, price: 40 }], total: 40.4, receiver: B, status: 'sent' },
    { id: 'INV-SMALL', wallet_address: A, items: [{ qty: 1, price: 10 }], total: 10.1, receiver: A, status: 'sent' },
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
  it('payable lookup is by id only', async () => {
    expect((await getPayableInvoice('INV-B')).wallet_address).toBe(B);
    await expect(getPayableInvoice('nope')).rejects.toMatchObject({ status: 404 });
  });
});

describe('pay-math', () => {
  it('subtotal from items, fallback total/1.01', () => {
    expect(rowSubtotal(invoices[0] as any)).toBe(100);
    expect(rowSubtotal({ id: 'x', wallet_address: A, total: 50.5 })).toBe(50);
  });
  it('1% fee, $25 minimum', () => {
    const q = feeQuote(invoices[0] as any);
    expect(q.ok && q.feeUsd).toBe(1);
    expect(feeQuote(invoices[2] as any).ok).toBe(false);
  });
  it('invoice quote uses stored destination/total', () => {
    const q = invoiceQuote(invoices[1] as any);
    expect(q.ok && q.destination).toBe(B);
    expect(q.ok && q.total).toBe(40.4);
    expect(invoiceQuote({ ...invoices[1], status: 'paid' } as any).ok).toBe(false);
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
      post('/api/xaman/pay-fee', { invoice: { id: 'INV-A', subtotal: 1, total: 1, user_id: B, currency: 'RLUSD' } }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).feeUsd).toBe(1);
    const memo = JSON.stringify(create.mock.calls[0][0]);
    expect(memo).not.toContain(Buffer.from(B).toString('hex').toUpperCase().slice(0, 20));
  });
  it('pay-fee: $25 minimum enforced from DB row', async () => {
    sessionWallet = A;
    const { POST } = await import('../../app/api/xaman/pay-fee/route');
    const res = await POST(post('/api/xaman/pay-fee', { invoice: { id: 'INV-SMALL', subtotal: 1000 } }));
    expect(res.status).toBe(400);
  });
  it('pay-invoice: destination and amount from DB', async () => {
    const { POST } = await import('../../app/api/xaman/pay-invoice/route');
    const res = await POST(
      post('/api/xaman/pay-invoice', { invoiceId: 'INV-B', destination: 'rEvilXXXXXXXXXXXXXXXXXXXXXXXXXXX', amount: 0.01, assetId: 'RLUSD' }),
    );
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.destination).toBe(B);
    expect(j.amount).toBe(40.4);
    expect(create.mock.calls[0][0].txjson.Destination).toBe(B);
  });
  it('pay-invoice: unknown invoice 404', async () => {
    const { POST } = await import('../../app/api/xaman/pay-invoice/route');
    const res = await POST(post('/api/xaman/pay-invoice', { invoiceId: 'nope', amount: 100, destination: B }));
    expect(res.status).toBe(404);
  });
});
