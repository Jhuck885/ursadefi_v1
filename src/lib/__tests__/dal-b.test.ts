import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('server-only', () => ({}));
const TOK = 'a'.repeat(64);
process.env.XUMM_API_KEY = 'test-key';
process.env.XUMM_API_SECRET = 'test-secret';
let ledgerTx: any = null;
vi.mock('../xrpl-tx', () => ({ fetchLedgerTx: async () => ledgerTx, fetchTaggedPayments: async () => [] }));

let sessionWallet: string | null = null;
let originOk = true;
vi.mock('../session', async (orig) => {
  const m = await orig<typeof import('../session')>();
  return {
    ...m,
    readSession: async () => (sessionWallet ? { wallet: sessionWallet, sid: 's', iat: 0, exp: 0 } : null),
    assertSameOrigin: () => {
      if (!originOk) throw new m.OriginError();
    },
  };
});

// ---- generic fake PostgREST over in-memory tables ----
type Row = Record<string, any>;
const T: Record<string, Row[]> = { invoices: [], clients: [], profiles: [] };
const dbCalls: string[] = [];
let missingFeeCol = true;
let missingAvatarCol = false;
function q(table: string) {
  const f: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  let payload: any = null;
  let wantRows = false;
  const rows = () => T[table].filter((r) => f.every((g) => g(r)));
  const exec = () => {
    if (missingFeeCol && table === 'invoices') {
      const p = Array.isArray(payload) ? payload[0] : payload;
      if ((op === 'update' && p && ['fee_paid_at', 'payment_tx_hash', 'fee_tx_hash'].some((c) => c in p)) || (op === 'select' && selCols.includes('fee_paid_at')))
        return { data: null, error: { code: '42703', message: 'column does not exist' } };
    }
    if (missingAvatarCol && table === 'profiles' && op === 'upsert' && payload && 'avatar' in payload)
      return { data: null, error: { code: 'PGRST204', message: "Could not find the 'avatar' column" } };
    if (op === 'select') return { data: rows(), error: null };
    if (op === 'insert') {
      const ins = (payload as Row[]).map((r) => ({ id: r.id ?? `c${T[table].length + 1}`, created_at: new Date().toISOString(), ...r }));
      T[table].push(...ins);
      return { data: ins, error: null };
    }
    if (op === 'upsert') {
      const ex = T[table].find((r) => r.wallet_address === payload.wallet_address);
      if (ex) Object.assign(ex, payload);
      else T[table].push({ ...payload });
      return { data: [ex ?? payload], error: null };
    }
    const hit = rows();
    if (op === 'update') hit.forEach((r) => Object.assign(r, payload));
    if (op === 'delete') T[table] = T[table].filter((r) => !hit.includes(r));
    return { data: wantRows ? hit.map((r) => ({ id: r.id })) : null, error: null };
  };
  let selCols = '';
  const api: any = {
    select: (c = '*') => {
      if (op === 'select') selCols = c;
      else wantRows = true;
      return api;
    },
    insert: (p: any) => ((op = 'insert'), (payload = p), api),
    upsert: (p: any) => ((op = 'upsert'), (payload = p), api),
    update: (p: any) => ((op = 'update'), (payload = p), api),
    delete: () => ((op = 'delete'), api),
    eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), api),
    in: (k: string, v: unknown[]) => (f.push((r) => v.includes(r[k])), api),
    is: (k: string, v: unknown) => (f.push((r) => (r[k] ?? null) === v), api),
    limit: () => api,
    order: () => api,
    maybeSingle: async () => {
      const r = exec();
      return { data: r.error ? null : (r.data as Row[])?.[0] ?? null, error: r.error };
    },
    single: async () => {
      const r = exec();
      return { data: r.error ? null : (r.data as Row[])?.[0] ?? null, error: r.error };
    },
    then: (res: any, rej: any) => Promise.resolve(exec()).then(res, rej),
  };
  return api;
}
vi.mock('../supabase-admin', () => ({ getSupabaseAdmin: () => ({ from: (t: string) => (dbCalls.push(t), q(t)) }) }));

let xamanPayload: any = null;
const create = vi.fn(async () => ({ uuid: 'u1', next: { always: 'x' }, refs: {} }));
vi.mock('xumm-sdk', () => ({ XummSdk: class { payload = { create, get: async () => xamanPayload }; } }));
vi.mock('@/lib/auth-store', () => ({
  AuthStoreUnavailable: class extends Error {},
  clientIp: () => '1.2.3.4',
  PAY_VIEW_LIMIT: { max: 60, windowSec: 600, lockoutSec: 600 },
  PAY_VIEW_PREFIX: 'payview:',
  PAY_CHECK_LIMIT: { max: 20, windowSec: 600, lockoutSec: 600 },
  PAY_CHECK_PREFIX: 'paycheck:',
  consumeAttempt: async (k: string, lim?: any) => ((globalThis as any).__rlKeys ??= []).push(k) && ((globalThis as any).__rlLims ??= []).push(lim) && ((globalThis as any).__rlBlock ? { ok: false, retryAfterSec: 1800 } : { ok: true, retryAfterSec: 0 }),
  hasRecentKey: async () => false,
  markKey: async () => {},
}));
vi.mock('@/lib/xrp-price', () => ({
  getXrpUsd: async () => 2,
  getXrpUsdAtLedger: async () => null,
  getXrpQuoteEligibility: async () => ({ ok: true as const, price: 2 }),
}));
const FEE_RX = 'rFeeReceiverXXXXXXXXXXXXXXXXXXXX';
vi.mock('@/lib/constants', async () => ({ ...(await import('../constants')), PLATFORM_FEE_RECEIVER: 'rFeeReceiverXXXXXXXXXXXXXXXXXXXX' }));

import { LEGACY_DEMO_WALLET_ADDRESS } from '../demo';
import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER, USDC_CURRENCY_HEX, USDC_ISSUER } from '../stablecoins';
import { canOwnerTransition } from '../dal/transitions';
import { invoiceQuote } from '../dal/pay-math';
import { verifyLedgerTx, txidFromPayload } from '../dal/verify-payload';

const A = 'rHUh9qqwb6NG3vC8WYjbxi8N3koehqhoG9';
const B = 'rhmfXAwnqjQ68kx1tDmPtEHrn76nmqWpLy';
const H = 'https://www.ursadefi.com';
const req = (method: string, path: string, body?: unknown) =>
  new Request(H + path, {
    method,
    headers: { 'content-type': 'application/json', origin: H },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const hex = (s: string) => Buffer.from(s).toString('hex').toUpperCase();
const TXID = 'A'.repeat(64);
const NFT = '0008'.padEnd(64, 'C');
const hexs = (x: string) => Buffer.from(x, 'utf8').toString('hex').toUpperCase();
const mintTx = (o: Record<string, any> = {}) => ({
  hash: TXID,
  validated: o.validated ?? true,
  TransactionType: o.type ?? 'NFTokenMint',
  Account: o.account ?? 'rHUh9qqwb6NG3vC8WYjbxi8N3koehqhoG9',
  Memos: [{ Memo: { MemoType: hexs('ursa-invoice'), MemoData: hexs(JSON.stringify({ id: o.memo ?? 'INV-MT' })) } }],
  meta: { TransactionResult: o.result ?? 'tesSUCCESS', ...(o.noMetaId ? {} : { nftoken_id: o.nft ?? NFT }), ...(o.meta || {}) },
});
const burnTx = (o: Record<string, any> = {}) => ({
  hash: TXID,
  validated: o.validated ?? true,
  TransactionType: o.type ?? 'NFTokenBurn',
  Account: o.account ?? 'rHUh9qqwb6NG3vC8WYjbxi8N3koehqhoG9',
  ...(o.owner ? { Owner: o.owner } : {}),
  NFTokenID: o.nft ?? NFT,
  meta: { TransactionResult: o.result ?? 'tesSUCCESS' },
});

const xaman = (signed = true) => ({ meta: { signed, resolved: signed, expired: false }, response: { txid: signed ? TXID : null } });
function ledger(over: { dest?: string; value?: string; delivered?: any; issuer?: string; memo?: string; memoType?: string; result?: string; validated?: boolean } = {}) {
  const amt = { currency: RLUSD_CURRENCY_HEX, issuer: over.issuer ?? RLUSD_ISSUER, value: over.value ?? '40.2' };
  return {
    hash: TXID,
    validated: over.validated ?? true,
    TransactionType: 'Payment',
    Destination: over.dest ?? B,
    Amount: { currency: RLUSD_CURRENCY_HEX, issuer: RLUSD_ISSUER, value: over.value ?? '40.2' },
    Memos: [{ Memo: { MemoType: hex(over.memoType ?? 'ursadefi-invoice'), MemoData: hex(JSON.stringify({ invoiceId: over.memo ?? 'INV-B' })) } }],
    meta: { TransactionResult: over.result ?? 'tesSUCCESS', delivered_amount: over.delivered ?? amt },
  };
}
// payload(): sets both the Xaman payload and the ledger tx
function payload(over: any = {}) {
  ledgerTx = ledger(over);
  return xaman(over.signed ?? true);
}

beforeEach(() => {
  sessionWallet = null;
  originOk = true;
  missingFeeCol = true;
  missingAvatarCol = false;
  dbCalls.length = 0;
  create.mockClear();
  T.invoices = [
    { id: 'INV-A', wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 100 }], total: 100.5, receiver: A, status: 'draft' },
    { id: 'INV-B', wallet_address: B, pay_token: TOK, items: [{ qty: 1, price: 40 }], total: 40.2, receiver: B, status: 'sent' },
    { id: 'INV-AFEE', wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 100 }], total: 100.5, receiver: A, status: 'paid_fee_due' },
  ];
  T.clients = [
    { id: 'c-a', wallet_address: A, name: 'Alice client' },
    { id: 'c-b', wallet_address: B, name: 'Bob client' },
  ];
  T.profiles = [{ wallet_address: B, company_name: 'Bob Co' }];
});

describe('invoice data routes', () => {
  it('list: 401 signed out, only own rows signed in', async () => {
    const { GET } = await import('../../app/api/data/invoices/route');
    expect((await GET(req('GET', '/api/data/invoices'))).status).toBe(401);
    sessionWallet = A;
    const j = await (await GET(req('GET', '/api/data/invoices'))).json();
    expect(j.data.map((r: Row) => r.id).sort()).toEqual(['INV-A', 'INV-AFEE']);
  });
  it('create: wallet from session (body wallet ignored), forced draft, amounts validated', async () => {
    const { POST } = await import('../../app/api/data/invoices/route');
    T.invoices = T.invoices.filter((r) => r.id !== 'INV-AFEE'); // no fee owed
    sessionWallet = A;
    const body = { id: 'INV-123456-abc', wallet_address: B, status: 'settled', items: [{ desc: 'x', qty: 1, price: 50 }], total: 50.25, receiver: A };
    expect((await POST(req('POST', '/api/data/invoices', body))).status).toBe(200);
    const row = T.invoices.find((r) => r.id === 'INV-123456-abc')!;
    expect(row.wallet_address).toBe(A);
    expect(row.status).toBe('draft');
    expect((await POST(req('POST', '/api/data/invoices', { ...body, id: 'INV-123456-abd', total: 1 }))).status).toBe(400);
    expect((await POST(req('POST', '/api/data/invoices', { ...body, id: 'INV-123456-abe', items: [{ qty: 1, price: 10 }], total: 10.05 }))).status).toBe(400);
  });
  it('create: refuse new USDC invoices (422)', async () => {
    const { POST } = await import('../../app/api/data/invoices/route');
    T.invoices = T.invoices.filter((r) => r.id !== 'INV-AFEE');
    sessionWallet = A;
    const base = { id: 'INV-123456-usdc', items: [{ desc: 'x', qty: 1, price: 50 }], total: 50.25, receiver: A };
    for (const extra of [{ currency: 'USDC' }, { preferred_asset: 'USDC' }, { settlement_rail: 'xrpl_usdc' }]) {
      const res = await POST(req('POST', '/api/data/invoices', { ...base, id: `INV-123456-${Object.keys(extra)[0].slice(0,4)}`, ...extra }));
      expect(res.status, JSON.stringify(extra)).toBe(422);
      expect((await res.json()).error).toMatch(/USDC is no longer accepted/i);
    }
    expect(T.invoices.find((r) => String(r.id).includes('INV-123456-'))).toBeFalsy();
  });
  it('create: bad origin 403, signed out 401', async () => {
    const { POST } = await import('../../app/api/data/invoices/route');
    originOk = false;
    expect((await POST(req('POST', '/api/data/invoices', {}))).status).toBe(403);
    originOk = true;
    expect((await POST(req('POST', '/api/data/invoices', {}))).status).toBe(401);
  });
  it("status/delete: another wallet's invoice is 404 and unchanged", async () => {
    const { PATCH, DELETE } = await import('../../app/api/data/invoices/[id]/route');
    sessionWallet = A;
    expect((await PATCH(req('PATCH', '/x', { status: 'paid_fee_due' }), ctx('INV-B'))).status).toBe(404);
    expect((await DELETE(req('DELETE', '/x'), ctx('INV-B'))).status).toBe(404);
    expect(T.invoices.find((r) => r.id === 'INV-B')!.status).toBe('sent');
  });
  it('status: draft -> sent allowed; settled never settable by owner', async () => {
    const { PATCH } = await import('../../app/api/data/invoices/[id]/route');
    T.invoices.find((r) => r.id === 'INV-AFEE')!.fee_paid_at = '2026-10-09T00:00:00Z'; // fee paid
    sessionWallet = A;
    expect((await PATCH(req('PATCH', '/x', { status: 'settled' }), ctx('INV-A'))).status).toBe(400);
    expect((await PATCH(req('PATCH', '/x', { status: 'sent' }), ctx('INV-A'))).status).toBe(200);
    expect(T.invoices.find((r) => r.id === 'INV-A')!.status).toBe('sent');
    expect((await PATCH(req('PATCH', '/x', { status: 'settled' }), ctx('INV-AFEE'))).status).toBe(400);
  });
  it('delete own invoice', async () => {
    const { DELETE } = await import('../../app/api/data/invoices/[id]/route');
    sessionWallet = A;
    expect((await DELETE(req('DELETE', '/x'), ctx('INV-A'))).status).toBe(200);
    expect(T.invoices.some((r) => r.id === 'INV-A')).toBe(false);
  });
});

describe('client data routes', () => {
  it('list scoped; signed out 401', async () => {
    const { GET, POST } = await import('../../app/api/data/clients/route');
    expect((await GET(req('GET', '/x'))).status).toBe(401);
    expect((await POST(req('POST', '/x', { name: 'n' }))).status).toBe(401);
    sessionWallet = A;
    const j = await (await GET(req('GET', '/x'))).json();
    expect(j.data.map((r: Row) => r.id)).toEqual(['c-a']);
  });
  it('create uses session wallet', async () => {
    const { POST } = await import('../../app/api/data/clients/route');
    sessionWallet = A;
    const j = await (await POST(req('POST', '/x', { name: 'New', wallet_address: B }))).json();
    expect(j.data.wallet_address).toBe(A);
  });
  it("update/delete another wallet's client denied", async () => {
    const { PATCH, DELETE } = await import('../../app/api/data/clients/[id]/route');
    sessionWallet = A;
    expect((await PATCH(req('PATCH', '/x', { name: 'pwn' }), ctx('c-b'))).status).toBe(404);
    expect((await DELETE(req('DELETE', '/x'), ctx('c-b'))).status).toBe(404);
    expect(T.clients.find((c) => c.id === 'c-b')!.name).toBe('Bob client');
    T.clients.find((c) => c.id === 'c-a')!.email = 'keep@x.com';
    expect((await PATCH(req('PATCH', '/x', { name: 'Renamed' }), ctx('c-a'))).status).toBe(200);
    expect(T.clients.find((c) => c.id === 'c-a')).toMatchObject({ name: 'Renamed', email: 'keep@x.com' });
    expect((await PATCH(req('PATCH', '/x', { name: '' }), ctx('c-a'))).status).toBe(400);
    originOk = false;
    expect((await DELETE(req('DELETE', '/x'), ctx('c-a'))).status).toBe(403);
  });
});

describe('profile data route', () => {
  it('signed out 401; reads/writes only the session wallet row', async () => {
    const { GET, PUT } = await import('../../app/api/data/profile/route');
    expect((await GET(req('GET', '/x'))).status).toBe(401);
    expect((await PUT(req('PUT', '/x', {}))).status).toBe(401);
    sessionWallet = A;
    expect((await (await GET(req('GET', '/x'))).json()).data).toBeNull();
    await PUT(req('PUT', '/x', { wallet_address: B, company_name: 'Alice Co' }));
    expect(T.profiles.find((p) => p.wallet_address === B)!.company_name).toBe('Bob Co');
    expect(T.profiles.find((p) => p.wallet_address === A)!.company_name).toBe('Alice Co');
  });
});

describe('profile avatar (0007)', () => {
  it('saves a whitelisted preset for the session wallet only; rejects unknown ids', async () => {
    const { GET, PUT } = await import('../../app/api/data/profile/route');
    expect((await PUT(req('PUT', '/x', { avatar: 'bear-blue' }))).status).toBe(401);
    sessionWallet = A;
    expect((await PUT(req('PUT', '/x', { avatar: 'bear-blue', wallet_address: B }))).status).toBe(200);
    expect(T.profiles.find((p) => p.wallet_address === A)!.avatar).toBe('bear-blue');
    expect(T.profiles.find((p) => p.wallet_address === B)!.avatar).toBeUndefined();
    expect((await (await GET(req('GET', '/x'))).json()).data.avatar).toBe('bear-blue');
    for (const bad of ['https://evil.example/x.png', 'BEAR', 'bear-pink', 42, { id: 'bear' }]) {
      expect((await PUT(req('PUT', '/x', { avatar: bad }))).status).toBe(400);
    }
    expect(T.profiles.find((p) => p.wallet_address === A)!.avatar).toBe('bear-blue');
    expect((await PUT(req('PUT', '/x', { avatar: null }))).status).toBe(200);
    expect(T.profiles.find((p) => p.wallet_address === A)!.avatar).toBeNull();
  });
  it('0007 not applied: avatar save is 503, other profile saves still work', async () => {
    const { PUT } = await import('../../app/api/data/profile/route');
    sessionWallet = A;
    missingAvatarCol = true;
    expect((await PUT(req('PUT', '/x', { avatar: 'bear-gold' }))).status).toBe(503);
    expect((await PUT(req('PUT', '/x', { company_name: 'Alice Co' }))).status).toBe(200);
  });
});

describe('demo mode never touches the DB', () => {
  it('every data route returns 403 with zero DB calls', async () => {
    sessionWallet = LEGACY_DEMO_WALLET_ADDRESS;
    const inv = await import('../../app/api/data/invoices/route');
    const invId = await import('../../app/api/data/invoices/[id]/route');
    const cl = await import('../../app/api/data/clients/route');
    const pr = await import('../../app/api/data/profile/route');
    const results = [
      await inv.GET(req('GET', '/x')),
      await inv.POST(req('POST', '/x', {})),
      await invId.PATCH(req('PATCH', '/x', { status: 'sent' }), ctx('INV-A')),
      await cl.GET(req('GET', '/x')),
      await pr.PUT(req('PUT', '/x', {})),
    ];
    expect(results.map((r) => r.status)).toEqual([403, 403, 403, 403, 403]);
    expect(dbCalls).toEqual([]);
  });
});

describe('payable statuses', () => {
  it('draft and missing status are not payable; sent/overdue are', () => {
    const base = { id: 'x', wallet_address: B, items: [{ qty: 1, price: 40 }], total: 40.2, receiver: B };
    expect(invoiceQuote({ ...base, status: 'draft' }).ok).toBe(false);
    expect(invoiceQuote({ ...base, status: null }).ok).toBe(false);
    expect(invoiceQuote({ ...base, status: 'sent' }).ok).toBe(true);
    expect(invoiceQuote({ ...base, status: 'overdue' }).ok).toBe(true);
  });
  it('transitions', () => {
    expect(canOwnerTransition('draft', 'sent')).toBe(true);
    expect(canOwnerTransition('sent', 'draft')).toBe(false);
    expect(canOwnerTransition('paid_fee_due', 'settled')).toBe(false);
    expect(canOwnerTransition('minted', 'burned')).toBe(true);
    expect(canOwnerTransition('paid_fee_due', 'minted')).toBe(true);
    for (const f of ['draft', 'sent', 'overdue', 'burned']) expect(canOwnerTransition(f, 'minted'), f).toBe(false);
    expect(canOwnerTransition('settled', 'minted')).toBe(true); // + fee_paid_at check in the DAL
  });
  it('pay-invoice refuses a draft', async () => {
    const { POST } = await import('../../app/api/xaman/pay-invoice/route');
    const res = await POST(req('POST', '/api/xaman/pay-invoice', { invoiceId: 'INV-A', payToken: TOK }) as any);
    expect(res.status).toBe(409);
    expect(create).not.toHaveBeenCalled();
  });
});

describe('server-verified payment (verify-payment)', () => {
  const U = '11111111-2222-3333-4444-555555555555';
  it('correct payload marks paid_fee_due', async () => {
    const { POST } = await import('../../app/api/xaman/verify-payment/route');
    xamanPayload = payload();
    const res = await POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-B', payToken: TOK }) as any);
    expect(res.status).toBe(200);
    expect((await res.json()).paid).toBe(true);
    expect(T.invoices.find((r) => r.id === 'INV-B')!.status).toBe('paid_fee_due');
  });
  it.each([
    ['wrong destination', { dest: A }],
    ['wrong amount', { value: '1' }],
    ['wrong invoice memo', { memo: 'INV-OTHER' }],
    ['failed tx', { result: 'tecPATH_DRY' }],
    ['partial payment: delivered short while Amount is full', { delivered: { currency: RLUSD_CURRENCY_HEX, issuer: RLUSD_ISSUER, value: '0.01' } }],
    ['wrong issuer', { issuer: 'rWrongIssuerXXXXXXXXXXXXXXXXXXXXX' }],
  ])('%s is rejected and status unchanged', async (_n, over) => {
    const { POST } = await import('../../app/api/xaman/verify-payment/route');
    xamanPayload = payload(over as any);
    const res = await POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-B', payToken: TOK }) as any);
    expect(res.status).toBe(422);
    expect(T.invoices.find((r) => r.id === 'INV-B')!.status).toBe('sent');
  });
  it('signed but not yet validated on ledger -> 202, nothing changes', async () => {
    const { POST } = await import('../../app/api/xaman/verify-payment/route');
    xamanPayload = payload({ validated: false });
    expect((await POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-B', payToken: TOK }) as any)).status).toBe(202);
    expect(T.invoices.find((r) => r.id === 'INV-B')!.status).toBe('sent');
    ledgerTx = null; // not found yet
    expect((await POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-B', payToken: TOK }) as any)).status).toBe(202);
    expect(T.invoices.find((r) => r.id === 'INV-B')!.status).toBe('sent');
  });
  it('validated + correct stores payment_tx_hash when the column exists', async () => {
    missingFeeCol = false;
    const { POST } = await import('../../app/api/xaman/verify-payment/route');
    xamanPayload = payload();
    expect((await POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-B', payToken: TOK }) as any)).status).toBe(200);
    expect(T.invoices.find((r) => r.id === 'INV-B')!.payment_tx_hash).toBe(TXID);
  });
  it('unsigned pending payload -> 202, nothing changes', async () => {
    const { POST } = await import('../../app/api/xaman/verify-payment/route');
    xamanPayload = { meta: { signed: false, resolved: false } };
    expect((await POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-B', payToken: TOK }) as any)).status).toBe(202);
    expect(T.invoices.find((r) => r.id === 'INV-B')!.status).toBe('sent');
  });
  it('bad origin 403', async () => {
    const { POST } = await import('../../app/api/xaman/verify-payment/route');
    originOk = false;
    expect((await POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-B', payToken: TOK }) as any)).status).toBe(403);
  });
  it('verifyLedgerTx rejects "unavailable" and other non-amount delivered_amount values', () => {
    const e = { txid: TXID, invoiceId: 'INV-B', payToken: TOK, destination: B, usd: 40.2, memoType: 'ursadefi-invoice' as const };
    for (const bad of ['unavailable', '20.1', '1e7', '', '-5', 42, [], {}, { currency: RLUSD_CURRENCY_HEX, issuer: RLUSD_ISSUER, value: 40.2 }]) {
      const v = verifyLedgerTx(ledger({ delivered: bad }), e);
      expect(v.ok, JSON.stringify(bad)).toBe(false);
      expect((v as any).pending, JSON.stringify(bad)).toBeFalsy();
    }
  });
  it('verifyLedgerTx: XRP without a server quote is refused; quoted XRP uses delivered_amount not Amount', () => {
    const e = { txid: TXID, invoiceId: 'INV-B', payToken: TOK, destination: B, usd: 40.2, memoType: 'ursadefi-invoice' as const };
    const l: any = ledger({ delivered: '20100000' });
    l.Amount = '20100000';
    expect(verifyLedgerTx(l, e)).toMatchObject({ ok: false, reason: 'XRP needs a server quote' });
    expect(verifyLedgerTx(l, { ...e, asset: 'XRP', minDrops: 20_100_000 }).ok).toBe(true);
    l.meta.delivered_amount = String(5 * 1e6); // short delivery, full Amount
    expect(verifyLedgerTx(l, { ...e, asset: 'XRP', minDrops: 20_100_000 })).toMatchObject({ ok: false, reason: 'underpaid' });
    expect(verifyLedgerTx(ledger({ validated: false }), e)).toMatchObject({ ok: false, pending: true });
    expect(txidFromPayload({ meta: { signed: true }, response: { txid: 'bad' } }).ok).toBe(false);
  });
});

describe('platform fee cannot be charged twice', () => {
  const U = '11111111-2222-3333-4444-555555555555';
  const quote = (over: any = {}) => ({ kind: 'platform-fee', invoiceId: over.memo ?? 'INV-AFEE', asset: 'RLUSD', feeCents: 50, quotedAt: Date.now(), ...(over.quote ?? {}) });
  const feePayload = (over: any = {}) => ({
    ...payload({ dest: FEE_RX, value: '0.5', memoType: 'platform-fee', memo: 'INV-AFEE', ...over }),
    custom_meta: { blob: quote(over) },
  });
  it('resolve-fee verifies server-side, settles, then pay-fee refuses', async () => {
    sessionWallet = A;
    const rf = await import('../../app/api/xaman/resolve-fee/route');
    const pf = await import('../../app/api/xaman/pay-fee/route');
    xamanPayload = feePayload({ dest: A });
    expect((await rf.POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-AFEE', payToken: TOK }) as any)).status).toBe(422);
    expect(T.invoices.find((r) => r.id === 'INV-AFEE')!.status).toBe('paid_fee_due');
    xamanPayload = feePayload();
    const ok = await rf.POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-AFEE', payToken: TOK }) as any);
    expect((await ok.json()).settled).toBe(true);
    expect(T.invoices.find((r) => r.id === 'INV-AFEE')!.status).toBe('settled');
    const again = await pf.POST(req('POST', '/x', { invoice: { id: 'INV-AFEE' } }) as any);
    expect(again.status).toBe(409);
    expect(create).not.toHaveBeenCalled();
  });
  it('minted invoice with fee_paid_at set is refused (column present)', async () => {
    missingFeeCol = false;
    sessionWallet = A;
    T.invoices.push({ id: 'INV-M', wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 100 }], total: 100.5, receiver: A, status: 'minted', fee_paid_at: '2026-10-09T00:00:00Z' });
    const pf = await import('../../app/api/xaman/pay-fee/route');
    expect((await pf.POST(req('POST', '/x', { invoice: { id: 'INV-M' } }) as any)).status).toBe(409);
  });
  it("resolve-fee: other wallet's invoice 404; signed out 401", async () => {
    const rf = await import('../../app/api/xaman/resolve-fee/route');
    xamanPayload = feePayload();
    expect((await rf.POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-AFEE', payToken: TOK }) as any)).status).toBe(401);
    sessionWallet = B;
    expect((await rf.POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-AFEE', payToken: TOK }) as any)).status).toBe(404);
  });
  it('resolve-fee refuses a non-fee-payable status (e.g. sent) without reading Xaman', async () => {
    sessionWallet = A;
    T.invoices.push({ id: 'INV-S', wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 100 }], total: 100.5, receiver: A, status: 'sent' });
    const rf = await import('../../app/api/xaman/resolve-fee/route');
    xamanPayload = feePayload({ memo: 'INV-S' });
    expect((await rf.POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-S', payToken: TOK }) as any)).status).toBe(409);
  });
  it('resolve-fee: unvalidated ledger tx -> 202, no change', async () => {
    sessionWallet = A;
    const rf = await import('../../app/api/xaman/resolve-fee/route');
    xamanPayload = feePayload({ validated: false });
    expect((await rf.POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-AFEE', payToken: TOK }) as any)).status).toBe(202);
    expect(T.invoices.find((r) => r.id === 'INV-AFEE')!.status).toBe('paid_fee_due');
  });
  it('resolve-fee stores fee_tx_hash + fee_paid_at when columns exist', async () => {
    missingFeeCol = false;
    sessionWallet = A;
    const rf = await import('../../app/api/xaman/resolve-fee/route');
    xamanPayload = feePayload();
    expect((await rf.POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-AFEE', payToken: TOK }) as any)).status).toBe(200);
    expect(T.invoices.find((r) => r.id === 'INV-AFEE')).toMatchObject({ status: 'settled', fee_tx_hash: TXID });
  });
});

describe('resolve-fee checks the quoted fee asset', () => {
  const U = '11111111-2222-3333-4444-555555555555';
  const blob = (q: any = {}) => ({ kind: 'platform-fee', invoiceId: 'INV-AFEE', asset: 'RLUSD', feeCents: 50, quotedAt: Date.now(), ...q });
  const run = async (ledgerOver: any, q: any = {}) => {
    sessionWallet = A;
    const x: any = payload({ dest: FEE_RX, value: '0.5', memoType: 'platform-fee', memo: 'INV-AFEE', ...ledgerOver });
    x.response.resolved_at = new Date().toISOString(); // signed just now
    xamanPayload = { ...x, custom_meta: { blob: blob(q) } };
    const rf = await import('../../app/api/xaman/resolve-fee/route');
    const res = await rf.POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-AFEE', payToken: TOK }) as any);
    return { status: res.status, body: await res.json(), row: T.invoices.find((r) => r.id === 'INV-AFEE')! };
  };
  it('exact mainnet RLUSD passes and records the asset', async () => {
    missingFeeCol = false;
    const r = await run({});
    expect(r.status).toBe(200);
    expect(r.body.asset).toBe('RLUSD');
    expect(r.row).toMatchObject({ status: 'settled', fee_asset: 'RLUSD' });
  });
  it('USDC is refused even for the right value', async () => {
    const r = await run({ delivered: { currency: USDC_CURRENCY_HEX, issuer: USDC_ISSUER, value: '0.5' } });
    expect(r.status).toBe(422);
    expect(r.body.reason).toBe('wrong currency or issuer');
    expect(r.row.status).toBe('paid_fee_due');
  });
  it('RLUSD code from the wrong issuer is refused', async () => {
    const r = await run({ delivered: { currency: RLUSD_CURRENCY_HEX, issuer: 'rEvilIssuerXXXXXXXXXXXXXXXXXXXXXXX', value: '0.5' } });
    expect(r.body.reason).toBe('wrong currency or issuer');
  });
  it('RLUSD one cent short is underpaid', async () => {
    const r = await run({ delivered: { currency: RLUSD_CURRENCY_HEX, issuer: RLUSD_ISSUER, value: '0.49' } });
    expect(r.body.reason).toBe('underpaid');
  });
  it('XRP at or above the quoted drops passes; below is underpaid; no loose tolerance', async () => {
    expect((await run({ delivered: '1000000' }, { asset: 'XRP', drops: 1_000_000 })).body.asset).toBe('XRP');
  });
  it('XRP one drop below the quote is underpaid', async () => {
    const r = await run({ delivered: '999999' }, { asset: 'XRP', drops: 1_000_000 });
    expect(r.body.reason).toBe('underpaid');
    expect(r.row.status).toBe('paid_fee_due');
  });
  // XRP quote age is measured at signing. Quote made 60 min ago, checked now.
  const xrpAt = async (signedMinAfterQuote: number | null, where: 'xaman' | 'iso' | 'ripple') => {
    const quotedAt = Date.now() - 60 * 60_000;
    const signedAt = signedMinAfterQuote === null ? null : quotedAt + signedMinAfterQuote * 60_000;
    sessionWallet = A;
    const l: any = ledger({ dest: FEE_RX, value: '0.5', memoType: 'platform-fee', memo: 'INV-AFEE', delivered: '1000000' });
    if (signedAt !== null && where === 'iso') l.close_time_iso = new Date(signedAt).toISOString();
    if (signedAt !== null && where === 'ripple') l.close_time = Math.floor(signedAt / 1000) - 946684800;
    ledgerTx = l;
    const x: any = xaman(true);
    if (signedAt !== null && where === 'xaman') x.response.resolved_at = new Date(signedAt).toISOString();
    xamanPayload = { ...x, custom_meta: { blob: blob({ asset: 'XRP', drops: 1_000_000, quotedAt }) } };
    const rf = await import('../../app/api/xaman/resolve-fee/route');
    const res = await rf.POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-AFEE', payToken: TOK }) as any);
    return { status: res.status, body: await res.json(), row: T.invoices.find((r) => r.id === 'INV-AFEE')! };
  };
  it('XRP signed 9 min after the quote and checked 60 min later passes (Xaman resolved_at)', async () => {
    expect((await xrpAt(9, 'xaman')).status).toBe(200);
  });
  it('XRP signing time can come from ledger close_time_iso or Ripple-epoch close_time', async () => {
    expect((await xrpAt(9, 'iso')).status).toBe(200);
  });
  it('XRP signed at 9 min via Ripple-epoch close_time passes', async () => {
    expect((await xrpAt(9, 'ripple')).status).toBe(200);
  });
  it('XRP signed 16 min after the quote is refused as stale', async () => {
    const r = await xrpAt(16, 'xaman');
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/fresh quote/);
    expect(r.row.status).toBe('paid_fee_due');
  });
  it('XRP with no signing time available fails closed', async () => {
    const r = await xrpAt(null, 'xaman');
    expect(r.status).toBe(409);
    expect(r.row.status).toBe('paid_fee_due');
  });
  it('an old RLUSD quote still settles (no price involved)', async () => {
    expect((await run({}, { quotedAt: Date.now() - 60 * 60_000 })).status).toBe(200);
  });
  it('XRP sent against an RLUSD quote is refused', async () => {
    expect((await run({ delivered: '99000000' })).body.reason).toBe('wrong currency or issuer');
  });
  it('a payload without a matching server quote is refused', async () => {
    expect((await run({}, { invoiceId: 'INV-OTHER' })).status).toBe(422);
    expect((await run({}, { asset: 'USDC' })).status).toBe(422);
    expect((await run({}, { feeCents: 1 })).status).toBe(422);
  });
});

describe('unpaid-fee block', () => {
  const body = { id: 'INV-999999-abc', items: [{ desc: 'x', qty: 1, price: 50 }], total: 50.25, receiver: 'rHUh9qqwb6NG3vC8WYjbxi8N3koehqhoG9' };
  it('create is refused (409 FEE_DUE) while an invoice owes its fee', async () => {
    const { POST } = await import('../../app/api/data/invoices/route');
    sessionWallet = A; // owns INV-AFEE (paid_fee_due, fee_paid_at null)
    const res = await POST(req('POST', '/x', body));
    expect(res.status).toBe(409);
    const j = await res.json();
    expect(j.code).toBe('FEE_DUE');
    expect(j.error).toContain('INV-AFEE');
    expect(T.invoices.some((r) => r.id === body.id)).toBe(false);
  });
  it('mark-as-sent is refused while a fee is owed', async () => {
    const { PATCH } = await import('../../app/api/data/invoices/[id]/route');
    sessionWallet = A;
    const res = await PATCH(req('PATCH', '/x', { status: 'sent' }), ctx('INV-A'));
    expect(res.status).toBe(409);
    expect(T.invoices.find((r) => r.id === 'INV-A')!.status).toBe('draft');
  });
  it('allowed again once the fee is paid (fee_paid_at set or settled)', async () => {
    const inv = await import('../../app/api/data/invoices/route');
    const one = await import('../../app/api/data/invoices/[id]/route');
    sessionWallet = A;
    T.invoices.find((r) => r.id === 'INV-AFEE')!.status = 'settled';
    expect((await inv.POST(req('POST', '/x', body))).status).toBe(200);
    expect((await one.PATCH(req('PATCH', '/x', { status: 'sent' }), ctx('INV-A'))).status).toBe(200);
  });
  it("another wallet's unpaid fee does not block", async () => {
    const { POST } = await import('../../app/api/data/invoices/route');
    sessionWallet = B; // INV-AFEE belongs to A
    expect((await POST(req('POST', '/x', { ...body, id: 'INV-999999-abd', receiver: 'rhmfXAwnqjQ68kx1tDmPtEHrn76nmqWpLy' }))).status).toBe(200);
  });
  it('a minted invoice with unpaid fee also blocks', async () => {
    const { POST } = await import('../../app/api/data/invoices/route');
    sessionWallet = A;
    T.invoices.find((r) => r.id === 'INV-AFEE')!.status = 'minted';
    expect((await POST(req('POST', '/x', body))).status).toBe(409);
  });
});

describe('C1: burn cannot bypass the fee block', () => {
  it('minted -> burned refused (409 FEE_DUE) while fee_paid_at is null; allowed once paid', async () => {
    const { PATCH } = await import('../../app/api/data/invoices/[id]/route');
    sessionWallet = A;
    missingFeeCol = false; // 0003 applied
    T.invoices.push({ id: 'INV-MB', wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 100 }], total: 100.5, receiver: A, status: 'minted', fee_paid_at: null, nftoken_id: NFT });
    ledgerTx = burnTx();
    const res = await PATCH(req('PATCH', '/x', { status: 'burned', burn_tx_hash: TXID }), ctx('INV-MB'));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('FEE_DUE');
    expect(T.invoices.find((r) => r.id === 'INV-MB')!.status).toBe('minted');
    T.invoices.find((r) => r.id === 'INV-MB')!.fee_paid_at = '2026-10-09T00:00:00Z';
    expect((await PATCH(req('PATCH', '/x', { status: 'burned', burn_tx_hash: TXID }), ctx('INV-MB'))).status).toBe(200);
  });
});

describe('/api/xaman/mint requires a session and same origin', () => {
  const body = { invoice: { id: 'INV-A', total: 100, to: 'X' } };
  it('401 without a session, 403 cross-site; never reaches Xaman', async () => {
    const { POST } = await import('../../app/api/xaman/mint/route');
    sessionWallet = null;
    expect((await POST(req('POST', '/x', body) as any)).status).toBe(401);
    sessionWallet = A;
    originOk = false;
    expect((await POST(req('POST', '/x', body) as any)).status).toBe(403);
    originOk = true;
    sessionWallet = LEGACY_DEMO_WALLET_ADDRESS;
    expect((await POST(req('POST', '/x', body) as any)).status).toBe(403);
  });
});

describe('server-side ledger verification for mint and burn', () => {
  const U = '11111111-2222-3333-4444-555555555555';
  const setup = (status: string, extra: Record<string, any> = {}) => {
    sessionWallet = A;
    missingFeeCol = false;
    T.invoices.push({ id: 'INV-MT', wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 100 }], total: 100.5, receiver: A, status, fee_paid_at: '2026-10-09T00:00:00Z', ...extra });
  };
  const row = () => T.invoices.find((r) => r.id === 'INV-MT')!;
  const patch = async (body: Record<string, any>) => {
    const { PATCH } = await import('../../app/api/data/invoices/[id]/route');
    return PATCH(req('PATCH', '/x', body), ctx('INV-MT'));
  };

  it('mint: validated tesSUCCESS NFTokenMint from the session wallet with this invoice memo -> minted, NFT id from ledger', async () => {
    expect(A).toBe('rHUh9qqwb6NG3vC8WYjbxi8N3koehqhoG9');
    setup('paid_fee_due');
    ledgerTx = mintTx();
    const res = await patch({ status: 'minted', xrpl_tx_hash: TXID, nftoken_id: 'F'.repeat(64) });
    expect(res.status).toBe(422); // client-claimed id differs from ledger
    expect(row().status).toBe('paid_fee_due');
    expect((await patch({ status: 'minted', xrpl_tx_hash: TXID })).status).toBe(200);
    expect(row()).toMatchObject({ status: 'minted', nftoken_id: NFT, xrpl_tx_hash: TXID });
  });
  it('mint: no tx hash -> 400; not validated -> 409 TX_PENDING; nothing changes', async () => {
    setup('paid_fee_due');
    expect((await patch({ status: 'minted' })).status).toBe(400);
    ledgerTx = mintTx({ validated: false });
    const r = await patch({ status: 'minted', xrpl_tx_hash: TXID });
    expect(r.status).toBe(409);
    expect((await r.json()).code).toBe('TX_PENDING');
    ledgerTx = null;
    expect((await patch({ status: 'minted', xrpl_tx_hash: TXID })).status).toBe(409);
    expect(row().status).toBe('paid_fee_due');
  });
  it.each([
    ['failed result', { result: 'tecNO_PERMISSION' }],
    ['other account', { account: 'rhmfXAwnqjQ68kx1tDmPtEHrn76nmqWpLy' }],
    ['wrong tx type', { type: 'Payment' }],
    ['other invoice memo', { memo: 'INV-OTHER' }],
  ])('mint refused (422): %s', async (_n, o) => {
    setup('paid_fee_due');
    ledgerTx = mintTx(o);
    expect((await patch({ status: 'minted', xrpl_tx_hash: TXID })).status).toBe(422);
    expect(row().status).toBe('paid_fee_due');
  });
  it('mint: NFT id derived from NFTokenPage diff when meta.nftoken_id is absent', async () => {
    setup('paid_fee_due');
    const tok = (id: string) => ({ NFToken: { NFTokenID: id } });
    ledgerTx = mintTx({ noMetaId: true, meta: { AffectedNodes: [{ ModifiedNode: { LedgerEntryType: 'NFTokenPage', PreviousFields: { NFTokens: [tok('1'.repeat(64))] }, FinalFields: { NFTokens: [tok('1'.repeat(64)), tok(NFT)] } } }] } });
    expect((await patch({ status: 'minted', xrpl_tx_hash: TXID })).status).toBe(200);
    expect(row().nftoken_id).toBe(NFT);
  });
  it('burn: must be a validated NFTokenBurn of THIS invoice NFT by the session wallet', async () => {
    setup('minted', { nftoken_id: NFT });
    for (const o of [{ nft: 'E'.repeat(64) }, { account: 'rhmfXAwnqjQ68kx1tDmPtEHrn76nmqWpLy' }, { owner: 'rhmfXAwnqjQ68kx1tDmPtEHrn76nmqWpLy' }, { result: 'tecNO_ENTRY' }, { type: 'NFTokenMint' }]) {
      ledgerTx = burnTx(o);
      expect((await patch({ status: 'burned', burn_tx_hash: TXID })).status).toBe(422);
      expect(row().status).toBe('minted');
    }
    ledgerTx = burnTx({ validated: false });
    expect((await patch({ status: 'burned', burn_tx_hash: TXID })).status).toBe(409);
    expect((await patch({ status: 'burned' })).status).toBe(400);
    ledgerTx = burnTx();
    expect((await patch({ status: 'burned', burn_tx_hash: TXID })).status).toBe(200);
    expect(row()).toMatchObject({ status: 'burned', nftoken_id: null });
  });
  it('burn via signed Xaman payload uuid: server reads the txid', async () => {
    setup('minted', { nftoken_id: NFT });
    xamanPayload = { meta: { signed: false } };
    const p = await patch({ status: 'burned', payload_uuid: U });
    expect(p.status).toBe(409);
    expect((await p.json()).code).toBe('TX_PENDING');
    xamanPayload = { meta: { signed: true, resolved: true }, response: { txid: TXID } };
    ledgerTx = burnTx();
    expect((await patch({ status: 'burned', payload_uuid: U })).status).toBe(200);
  });
  it('burn with no NFT on record is refused', async () => {
    setup('minted', { nftoken_id: null });
    ledgerTx = burnTx();
    expect((await patch({ status: 'burned', burn_tx_hash: TXID })).status).toBe(409);
  });
});

describe('pay token on payer routes', () => {
  const U = '11111111-2222-3333-4444-555555555555';
  it('pay-invoice and verify-payment 404 without the right token', async () => {
    const pi = await import('../../app/api/xaman/pay-invoice/route');
    const vp = await import('../../app/api/xaman/verify-payment/route');
    for (const t of [undefined, '', 'b'.repeat(64), TOK.slice(1)]) {
      expect((await pi.POST(req('POST', '/x', { invoiceId: 'INV-B', payToken: t }) as any)).status).toBe(404);
      expect((await vp.POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-B', payToken: t }) as any)).status).toBe(404);
    }
    expect(T.invoices.find((r) => r.id === 'INV-B')!.status).toBe('sent');
  });
  it('a created invoice gets its own random 64-hex pay token', async () => {
    const { POST } = await import('../../app/api/data/invoices/route');
    T.invoices = T.invoices.filter((r) => r.id !== 'INV-AFEE');
    sessionWallet = A;
    const b = { items: [{ desc: 'x', qty: 1, price: 50 }], total: 50.25, receiver: A };
    expect((await POST(req('POST', '/x', { ...b, id: 'INV-777777-a', pay_token: 'x'.repeat(64) }))).status).toBe(200);
    expect((await POST(req('POST', '/x', { ...b, id: 'INV-777777-b' }))).status).toBe(200);
    const [t1, t2] = ['INV-777777-a', 'INV-777777-b'].map((id) => T.invoices.find((r) => r.id === id)!.pay_token);
    expect(t1).toMatch(/^[0-9a-f]{64}$/);
    expect(t1).not.toBe('x'.repeat(64)); // client cannot choose it
    expect(t1).not.toBe(t2);
  });
});

describe('settled -> minted only when fee_paid_at is set', () => {
  const U2 = 'INV-ST';
  const setup = (fee: string | null) => {
    sessionWallet = A;
    missingFeeCol = false;
    T.invoices.push({ id: U2, wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 100 }], total: 100.5, receiver: A, status: 'settled', fee_paid_at: fee });
  };
  const row = () => T.invoices.find((r) => r.id === U2)!;
  const patch = async (body: Record<string, any>) => {
    const { PATCH } = await import('../../app/api/data/invoices/[id]/route');
    return PATCH(req('PATCH', '/x', body), ctx(U2));
  };
  it('allowed with fee_paid_at and a verified mint tx', async () => {
    setup('2026-10-09T00:00:00Z');
    ledgerTx = mintTx({ memo: U2 });
    expect((await patch({ status: 'minted', xrpl_tx_hash: TXID })).status).toBe(200);
    expect(row()).toMatchObject({ status: 'minted', nftoken_id: NFT, xrpl_tx_hash: TXID });
  });
  it('refused (409 FEE_DUE) when fee_paid_at is null; nothing changes', async () => {
    setup(null);
    ledgerTx = mintTx({ memo: U2 });
    const r = await patch({ status: 'minted', xrpl_tx_hash: TXID });
    expect(r.status).toBe(409);
    expect((await r.json()).code).toBe('FEE_DUE');
    expect(row().status).toBe('settled');
  });
  it('fails closed (503) when fee_paid_at cannot be read', async () => {
    setup('2026-10-09T00:00:00Z');
    missingFeeCol = true;
    ledgerTx = mintTx({ memo: U2 });
    expect((await patch({ status: 'minted', xrpl_tx_hash: TXID })).status).toBe(503);
    expect(row().status).toBe('settled');
  });
  it('still refused from draft/sent/burned', async () => {
    for (const st of ['draft', 'sent', 'burned']) {
      sessionWallet = A;
      T.invoices = T.invoices.filter((r) => r.id !== U2);
      T.invoices.push({ id: U2, wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 100 }], total: 100.5, receiver: A, status: st, fee_paid_at: '2026-10-09T00:00:00Z' });
      ledgerTx = mintTx({ memo: U2 });
      expect((await patch({ status: 'minted', xrpl_tx_hash: TXID })).status).toBe(400);
    }
  });
});

describe('public payer view /api/pay/invoice', () => {
  const call = async (body: Record<string, any>) => {
    const { POST } = await import('../../app/api/pay/invoice/route');
    return POST(req('POST', '/x', body) as any);
  };
  it('id + token -> payer-safe fields only', async () => {
    T.invoices.find((r) => r.id === 'INV-B')!.from_name = 'Bob LLC';
    const res = await call({ invoiceId: 'INV-B', token: TOK });
    expect(res.status).toBe(200);
    expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const { invoice } = await res.json();
    expect(Object.keys(invoice).sort()).toEqual(['currency', 'description', 'destinationTag', 'dueDate', 'fee', 'id', 'items', 'network', 'paidBy', 'payable', 'payee', 'preferredAsset', 'receiver', 'status', 'subtotal', 'total', 'xrpAmount', 'xrpAvailable', 'issuerLogo'].sort());
    expect(invoice.preferredAsset).toBeNull();
    expect(invoice.issuerLogo).toBeNull();
    expect(JSON.stringify(invoice)).not.toContain('wallet_address');
    expect(invoice).toMatchObject({ id: 'INV-B', payee: 'Bob LLC', status: 'sent', payable: true, currency: 'USD', subtotal: 40, fee: 0.2, total: 40.2 });
    expect(JSON.stringify(invoice)).not.toContain(TOK);
    expect(JSON.stringify(invoice)).not.toContain('wallet_address');
  });
  it('wrong / missing / short token or unknown id -> 404 (same response)', async () => {
    const bodies = [{ invoiceId: 'INV-B', token: 'b'.repeat(64) }, { invoiceId: 'INV-B' }, { invoiceId: 'INV-B', token: TOK.slice(2) }, { invoiceId: 'INV-NOPE', token: TOK }, { token: TOK }];
    const texts = new Set<string>();
    for (const b of bodies) {
      const r = await call(b);
      expect(r.status).toBe(404);
      texts.add(await r.text());
    }
    expect(texts.size).toBe(1);
  });
  it('token in the query string is ignored (body only)', async () => {
    const { POST } = await import('../../app/api/pay/invoice/route');
    const r = await POST(req('POST', `/x?t=${TOK}`, { invoiceId: 'INV-B' }) as any);
    expect(r.status).toBe(404);
  });
  it('cross-site -> 403; rate limited per IP -> 429', async () => {
    originOk = false;
    expect((await call({ invoiceId: 'INV-B', token: TOK })).status).toBe(403);
    originOk = true;
    (globalThis as any).__rlKeys = [];
    (globalThis as any).__rlBlock = true;
    const r = await call({ invoiceId: 'INV-B', token: TOK });
    (globalThis as any).__rlBlock = false;
    expect(r.status).toBe(429);
    expect((globalThis as any).__rlKeys).toEqual(['payview:1.2.3.4']);
    expect((globalThis as any).__rlLims.at(-1)).toEqual({ max: 60, windowSec: 600, lockoutSec: 600 });
  });
  it('non-payable invoice is shown but payable=false', async () => {
    T.invoices.find((r) => r.id === 'INV-B')!.status = 'paid_fee_due';
    const { invoice } = await (await call({ invoiceId: 'INV-B', token: TOK })).json();
    expect(invoice.payable).toBe(false);
  });
});


describe('0008 destination tag + manual mark as paid', () => {
  const U = '11111111-2222-3333-4444-555555555555';
  it('create assigns a random tag in 1..4294967295', async () => {
    const { POST } = await import('../../app/api/data/invoices/route');
    T.invoices = T.invoices.filter((r) => r.id !== 'INV-AFEE');
    sessionWallet = A;
    const body = { id: 'INV-TAG-000001', items: [{ desc: 'x', qty: 1, price: 50 }], total: 50.25, receiver: A };
    expect((await POST(req('POST', '/api/data/invoices', body))).status).toBe(200);
    const t = T.invoices.find((r) => r.id === 'INV-TAG-000001')!.destination_tag;
    expect(Number.isInteger(t) && t >= 1 && t <= 4294967295).toBe(true);
  });
  it('blank receiver (form never sets one) defaults to the session wallet; invalid one still 400', async () => {
    const { POST } = await import('../../app/api/data/invoices/route');
    T.invoices = T.invoices.filter((r) => r.id !== 'INV-AFEE');
    sessionWallet = A;
    const body = { id: 'INV-1791663701365-0123456789ab', items: [{ desc: 'x', qty: 1, price: 50 }], total: 50.25, receiver: '' };
    expect((await POST(req('POST', '/api/data/invoices', body))).status).toBe(200);
    const row = T.invoices.find((r) => r.id === body.id)!;
    expect(row.receiver).toBe(A);
    expect(Number.isInteger(row.destination_tag)).toBe(true);
    expect((await POST(req('POST', '/api/data/invoices', { ...body, id: 'INV-1791663701366-0123456789ab', receiver: 'nope' }))).status).toBe(400);
  });
  it('M2: receiver must be the session wallet (another valid address -> 400); checksum typo -> 400', async () => {
    const { POST } = await import('../../app/api/data/invoices/route');
    T.invoices = T.invoices.filter((r) => r.id !== 'INV-AFEE');
    sessionWallet = A;
    const body = { id: 'INV-1791663701367-0123456789ab', items: [{ desc: 'x', qty: 1, price: 50 }], total: 50.25, receiver: B };
    expect((await POST(req('POST', '/api/data/invoices', body))).status).toBe(400);
    expect(T.invoices.find((r) => r.id === body.id)).toBeUndefined();
    const typo = A.slice(0, -1) + (A.endsWith('9') ? '8' : '9');
    expect((await POST(req('POST', '/api/data/invoices', { ...body, receiver: typo }))).status).toBe(400);
    expect((await POST(req('POST', '/api/data/invoices', { ...body, receiver: A }))).status).toBe(200);
  });
  it('Xaman pay-invoice payload carries the DestinationTag', async () => {
    T.invoices.find((r) => r.id === 'INV-B')!.destination_tag = 424242;
    const { POST } = await import('../../app/api/xaman/pay-invoice/route');
    const res = await POST(req('POST', '/x', { invoiceId: 'INV-B', payToken: TOK, assetId: 'RLUSD' }) as any);
    expect(res.status).toBe(200);
    expect((create.mock.calls[0] as any)[0].txjson.DestinationTag).toBe(424242);
  });
  it('verify-payment accepts a ledger match by DestinationTag without the memo', async () => {
    T.invoices.find((r) => r.id === 'INV-B')!.destination_tag = 424242;
    const { POST } = await import('../../app/api/xaman/verify-payment/route');
    xamanPayload = payload({ memo: 'INV-OTHER' });
    ledgerTx.DestinationTag = 424242;
    T.invoices.find((r) => r.id === 'INV-B')!.created_at = new Date(Date.now() - 3600_000).toISOString();
    ledgerTx.close_time_iso = new Date().toISOString();
    const res = await POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-B', payToken: TOK }) as any);
    expect(res.status).toBe(200);
    expect(T.invoices.find((r) => r.id === 'INV-B')!.status).toBe('paid_fee_due');
  });
  it('manual mark as paid: owner only, sent/overdue only, -> paid_fee_due with paid_manually_at; fee still owed', async () => {
    const { PATCH } = await import('../../app/api/data/invoices/[id]/route');
    const { POST } = await import('../../app/api/data/invoices/route');
    T.invoices = T.invoices.filter((r) => r.id !== 'INV-AFEE');
    // not the owner
    sessionWallet = A;
    expect((await PATCH(req('PATCH', '/x', { status: 'paid_fee_due' }), ctx('INV-B'))).status).toBe(404);
    // draft refused
    expect((await PATCH(req('PATCH', '/x', { status: 'paid_fee_due' }), ctx('INV-A'))).status).toBe(400);
    expect(T.invoices.find((r) => r.id === 'INV-A')!.paid_manually_at).toBeUndefined();
    // cross-site refused
    sessionWallet = B;
    originOk = false;
    expect((await PATCH(req('PATCH', '/x', { status: 'paid_fee_due' }), ctx('INV-B'))).status).toBe(403);
    originOk = true;
    // sent -> paid_fee_due, recorded as manual
    expect((await PATCH(req('PATCH', '/x', { status: 'paid_fee_due' }), ctx('INV-B'))).status).toBe(200);
    const row = T.invoices.find((r) => r.id === 'INV-B')!;
    expect(row.status).toBe('paid_fee_due');
    expect(typeof row.paid_manually_at).toBe('string');
    expect(row.fee_paid_at ?? null).toBeNull();
    // never skips the fee: cannot jump to settled, and the fee block applies to new invoices
    expect((await PATCH(req('PATCH', '/x', { status: 'settled' }), ctx('INV-B'))).status).toBe(400);
    const res = await POST(req('POST', '/api/data/invoices', { id: 'INV-TAG-000002', items: [{ desc: 'x', qty: 1, price: 50 }], total: 50.25, receiver: B }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('FEE_DUE');
  });
  it('transitions: paid_fee_due only from sent/overdue', () => {
    expect(canOwnerTransition('sent', 'paid_fee_due')).toBe(true);
    expect(canOwnerTransition('overdue', 'paid_fee_due')).toBe(true);
    for (const f of ['draft', 'paid_fee_due', 'settled', 'minted']) expect(canOwnerTransition(f, 'paid_fee_due'), f).toBe(false);
  });
  it('/api/pay/check: cross-site 403, rate-limited per IP+invoice (429), unknown token 404', async () => {
    const { POST } = await import('../../app/api/pay/check/route');
    originOk = false;
    expect((await POST(req('POST', '/x', { invoiceId: 'INV-B', token: TOK }))).status).toBe(403);
    originOk = true;
    (globalThis as any).__rlKeys = [];
    expect((await POST(req('POST', '/x', { invoiceId: 'INV-B', token: 'x'.repeat(64) }))).status).toBe(404);
    expect((globalThis as any).__rlKeys).toContain('paycheck:1.2.3.4:INV-B');
    (globalThis as any).__rlBlock = true;
    expect((await POST(req('POST', '/x', { invoiceId: 'INV-B', token: TOK }))).status).toBe(429);
    (globalThis as any).__rlBlock = false;
  });
});

describe('payer view issuer logo', () => {
  it('safe logo passes through; unsafe becomes null', async () => {
    const { getPayerView } = await import('../dal/invoices');
    const row = T.invoices.find((r) => r.pay_token)!;
    const owner = row.wallet_address;
    T.profiles = [{ wallet_address: owner, logo_data_url: 'data:image/png;base64,AAAA' }];
    expect((await getPayerView(row.id, row.pay_token)).issuerLogo).toBe('data:image/png;base64,AAAA');
    T.profiles = [{ wallet_address: owner, logo_data_url: 'data:image/svg+xml;base64,AAAA' }];
    expect((await getPayerView(row.id, row.pay_token)).issuerLogo).toBeNull();
  });
});

describe('admin fee waiver', () => {
  const waive = async (id = 'INV-AFEE') => {
    const r = await import('../../app/api/invoices/waive-fee/route');
    return r.POST(req('POST', '/api/invoices/waive-fee', { invoiceId: id }) as any);
  };
  const row = (id: string) => T.invoices.find((r) => r.id === id)!;
  beforeEach(() => {
    missingFeeCol = false;
    delete process.env.ADMIN_WALLETS;
  });

  it('non-admin wallet gets 403 and nothing changes', async () => {
    process.env.ADMIN_WALLETS = B;
    sessionWallet = A;
    expect((await waive()).status).toBe(403);
    expect(row('INV-AFEE').status).toBe('paid_fee_due');
    expect(row('INV-AFEE').fee_paid_at).toBeUndefined();
  });
  it('ADMIN_WALLETS unset or empty -> 403 (fails closed)', async () => {
    sessionWallet = A;
    expect((await waive()).status).toBe(403);
    process.env.ADMIN_WALLETS = ' , not-an-address ';
    expect((await waive()).status).toBe(403);
    expect(row('INV-AFEE').status).toBe('paid_fee_due');
  });
  it('signed out -> 401; cross-origin -> 403', async () => {
    process.env.ADMIN_WALLETS = A;
    expect((await waive()).status).toBe(401);
    sessionWallet = A;
    originOk = false;
    expect((await waive()).status).toBe(403);
  });
  it('admin waives own fee-due invoice: settled + fee_paid_at + waiver marker', async () => {
    process.env.ADMIN_WALLETS = `${B}, ${A}`;
    sessionWallet = A;
    const res = await waive();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, status: 'settled', waived: true });
    const r = row('INV-AFEE');
    expect(r.status).toBe('settled');
    expect(r.fee_paid_at).toBeTruthy();
    expect(r.fee_waived_at).toBe(r.fee_paid_at);
    expect(r.fee_waived_by).toBe(A);
    expect(r.fee_tx_hash).toBeUndefined();
  });
  it('already-paid fee -> 409 (settled, or fee_paid_at set)', async () => {
    process.env.ADMIN_WALLETS = A;
    sessionWallet = A;
    expect((await waive()).status).toBe(200);
    expect((await waive()).status).toBe(409);
    T.invoices.push({ id: 'INV-M2', wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 100 }], total: 100.5, receiver: A, status: 'minted', fee_paid_at: '2026-10-09T00:00:00Z' });
    expect((await waive('INV-M2')).status).toBe(409);
  });
  it("no fee due (sent) -> 409; another wallet's invoice -> 404", async () => {
    process.env.ADMIN_WALLETS = A;
    sessionWallet = A;
    T.invoices.push({ id: 'INV-S2', wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 100 }], total: 100.5, receiver: A, status: 'sent' });
    expect((await waive('INV-S2')).status).toBe(409);
    expect((await waive('INV-B')).status).toBe(404);
    expect(row('INV-B').status).toBe('sent');
  });
  it('without migration 0010 -> 503 and nothing written', async () => {
    missingFeeCol = true;
    process.env.ADMIN_WALLETS = A;
    sessionWallet = A;
    T.invoices.push({ id: 'INV-F3', wallet_address: A, pay_token: TOK, items: [{ qty: 1, price: 100 }], total: 100.5, receiver: A, status: 'paid_fee_due' });
    expect((await waive('INV-F3')).status).toBe(503);
    expect(row('INV-F3').status).toBe('paid_fee_due');
  });
  it('/api/auth/session reports isAdmin only for allowlisted wallets', async () => {
    const s = await import('../../app/api/auth/session/route');
    sessionWallet = A;
    expect(await (await s.GET()).json()).toEqual({ wallet: A, isAdmin: false });
    process.env.ADMIN_WALLETS = A;
    expect(await (await s.GET()).json()).toEqual({ wallet: A, isAdmin: true });
    sessionWallet = B;
    expect((await (await s.GET()).json()).isAdmin).toBe(false);
  });
});

describe('XRP invoice payment against the locked quote', () => {
  const U = '11111111-2222-3333-4444-555555555555';
  const now = Date.now();
  const quote = (o: any = {}) => ({ kind: 'invoice-xrp', invoiceId: 'INV-B', totalCents: 4020, drops: 20_100_000, rate: 2, source: 'xrpl-amm-book', createdAt: now - 60_000, expiresAt: now + 4 * 60_000, ...o });
  const run = async (delivered: string, o: { q?: any; closeMs?: number | null; noBlob?: boolean } = {}) => {
    const p: any = payload({ delivered });
    if (!o.noBlob) p.custom_meta = { blob: quote(o.q) };
    xamanPayload = p;
    if (o.closeMs !== null) ledgerTx.close_time_iso = new Date(o.closeMs ?? now).toISOString();
    const { POST } = await import('../../app/api/xaman/verify-payment/route');
    return POST(req('POST', '/x', { uuid: U, invoiceId: 'INV-B', payToken: TOK }) as any);
  };
  const st = () => T.invoices.find((r) => r.id === 'INV-B')!.status;

  it('exact quoted drops, in time -> paid', async () => {
    expect((await run('20100000')).status).toBe(200);
    expect(st()).toBe('paid_fee_due');
  });
  it('overpay (more drops than quoted) -> paid', async () => {
    expect((await run('25000000')).status).toBe(200);
  });
  it('underpay by 1 drop -> 422 underpaid, unchanged', async () => {
    const r = await run('20099999');
    expect(r.status).toBe(422);
    expect((await r.json()).reason).toBe('underpaid');
    expect(st()).toBe('sent');
  });
  it('validated within the 2-min grace after expiry -> paid; after grace -> 409, unchanged', async () => {
    expect((await run('20100000', { q: { createdAt: now - 6 * 60_000, expiresAt: now - 60_000 } })).status).toBe(200);
    T.invoices.find((r) => r.id === 'INV-B')!.status = 'sent';
    const late = await run('20100000', { q: { createdAt: now - 8 * 60_000, expiresAt: now - 3 * 60_000 } });
    expect(late.status).toBe(409);
    expect(st()).toBe('sent');
  });
  it('unknown validation time -> late (fail closed)', async () => {
    expect((await run('20100000', { closeMs: null })).status).toBe(409);
  });
  it('no quote, a quote for another invoice or another total -> 422; live price is never used', async () => {
    expect((await run('20100000', { noBlob: true })).status).toBe(422);
    expect((await run('20100000', { q: { invoiceId: 'INV-A' } })).status).toBe(422);
    expect((await run('20100000', { q: { totalCents: 4000 } })).status).toBe(422);
    expect(st()).toBe('sent');
  });
});
