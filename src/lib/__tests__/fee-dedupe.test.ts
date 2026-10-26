import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER } from '../stablecoins';
vi.mock('server-only', () => ({}));
process.env.XUMM_API_KEY = 'test-key';
process.env.XUMM_API_SECRET = 'test-secret';

const A = 'rHUh9qqwb6NG3vC8WYjbxi8N3koehqhoG9';
const FEE_RX = 'rFeeReceiverXXXXXXXXXXXXXXXXXXXX';
const hex = (s: string) => Buffer.from(s, 'utf8').toString('hex').toUpperCase();
vi.mock('@/lib/constants', async () => ({ ...(await import('../constants')), PLATFORM_FEE_RECEIVER: 'rFeeReceiverXXXXXXXXXXXXXXXXXXXX' }));
vi.mock('@/lib/session', async (orig) => ({ ...(await orig<typeof import('../session')>()), assertSameOrigin: () => {} }));
vi.mock('@/lib/xrp-price', () => ({ getXrpUsd: async () => 2 }));

let feePaid = false;
const marked: string[] = [];
const row = { id: 'INV-1', wallet_address: A, items: [{ qty: 1, price: 100 }], subtotal: 100, total: 101, receiver: A, status: 'paid_fee_due', created_at: '2026-10-01T00:00:00Z' };
vi.mock('@/lib/dal/invoices', () => ({
  getOwnedInvoice: async () => ({ wallet: A, row }),
  isFeePaid: async () => feePaid,
  markFeePaidVerified: async (_w: string, _r: unknown, txid: string) => void marked.push(txid),
}));

let sent: any[] | null = [];
vi.mock('@/lib/xrpl-tx', () => ({ fetchSentPayments: async () => sent, fetchLedgerTx: async () => null }));

// Fake Xaman: identifiers are unique per app, like the real API.
type P = { meta: any; custom_meta: any; payload: any; next: { always: string } };
const store = new Map<string, P>();
let cancelReason = 'OK';
let seq = 0;
const tick = () => new Promise((r) => setTimeout(r, 0));
const create = vi.fn(async (p: any) => {
  await tick();
  const id = p.custom_meta.identifier;
  if ([...store.values()].some((x) => x.custom_meta.identifier === id)) throw new Error('Duplicate custom identifier');
  const uuid = `00000000-0000-0000-0000-${String(++seq).padStart(12, '0')}`;
  const x: P = {
    meta: { uuid, signed: false, resolved: false, expired: false, cancelled: false },
    custom_meta: p.custom_meta,
    payload: { expires_at: new Date(Date.now() + 10 * 60_000).toISOString() },
    next: { always: `https://xumm.app/sign/${uuid}` },
  };
  store.set(uuid, x);
  return { uuid, next: x.next, refs: {} };
});
const failGet = new Set<string>();
// Like xumm-sdk 1.11.2: with returnErrors, not-found throws "Error code 404 …"; without it, any error is null.
const get = vi.fn(async (id: string, returnErrors = false) => {
  await tick();
  const ci = id.startsWith('ci/') ? id.slice(3) : null;
  if (ci && failGet.has(ci)) {
    if (!returnErrors) return null;
    throw new Error('Unexpected response from XUMM API [GET:payload]');
  }
  const x = ci ? [...store.values()].find((p) => p.custom_meta.identifier === ci) : store.get(id);
  if (x) return { meta: x.meta, custom_meta: x.custom_meta, payload: x.payload };
  if (returnErrors) throw new Error('Error code 404, see XUMM Dev Console, reference: test-ref');
  return null;
});
const cancel = vi.fn(async (uuid: string) => {
  const x = store.get(uuid)!;
  if (cancelReason === 'OK') x.meta.cancelled = x.meta.resolved = true;
  return { result: { cancelled: cancelReason === 'OK', reason: cancelReason }, meta: x.meta };
});
vi.mock('xumm-sdk', () => ({ XummSdk: class { payload = { create, get, cancel }; } }));

const post = (body: unknown) =>
  new Request('https://www.ursadefi.com/api/xaman/pay-fee', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const pay = async (feeAsset = 'RLUSD') => {
  const { POST } = await import('../../app/api/xaman/pay-fee/route');
  const res = await POST(post({ invoice: { id: 'INV-1' }, feeAsset }) as any);
  return { status: res.status, body: await res.json() };
};
const only = () => [...store.values()];

beforeEach(() => {
  store.clear();
  feePaid = false;
  marked.length = 0;
  sent = [];
  cancelReason = 'OK';
  failGet.clear();
  vi.useRealTimers();
  create.mockClear();
  get.mockClear();
  cancel.mockClear();
});

describe('pay-fee keeps one fee request per invoice', () => {
  it('identifiers fit the Xaman limit and differ per invoice, slot and counter', async () => {
    const { feeIdentifier } = await import('../fee-payload-guard');
    const ids = [feeIdentifier('INV-1', 2_950_000, 0), feeIdentifier('INV-2', 2_950_000, 0), feeIdentifier('INV-1', 2_950_001, 0), feeIdentifier('INV-1', 2_950_000, 1)];
    expect(new Set(ids).size).toBe(4);
    for (const id of ids) expect(id.length).toBeLessThanOrEqual(40);
  });

  it('concurrent requests get the same payload; only one exists', async () => {
    const [a, b] = await Promise.all([pay(), pay()]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body.uuid).toBe(b.body.uuid);
    expect(only()).toHaveLength(1);
  });

  it('a live request is reused, not duplicated', async () => {
    const first = await pay();
    const again = await pay();
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ uuid: first.body.uuid, reused: true, signed: false });
    expect(again.body.next).toBe(`https://xumm.app/sign/${first.body.uuid}`);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('after the request expires, a new one is created', async () => {
    const first = await pay();
    store.get(first.body.uuid)!.meta.expired = true;
    const second = await pay();
    expect(second.status).toBe(200);
    expect(second.body.uuid).not.toBe(first.body.uuid);
    expect(second.body.reused).toBeUndefined();
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('a declined request does not block a new one', async () => {
    const first = await pay();
    store.get(first.body.uuid)!.meta.resolved = true;
    expect((await pay()).body.uuid).not.toBe(first.body.uuid);
  });

  it('a signed but unrecorded request is returned for checking, never a new one', async () => {
    const first = await pay();
    Object.assign(store.get(first.body.uuid)!.meta, { signed: true, resolved: true });
    const again = await pay();
    expect(again.body).toMatchObject({ uuid: first.body.uuid, signed: true, next: null });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('switching asset cancels the unopened request first', async () => {
    const first = await pay('RLUSD');
    const xrp = await pay('XRP');
    expect(cancel).toHaveBeenCalledWith(first.body.uuid);
    expect(xrp.body.uuid).not.toBe(first.body.uuid);
    expect(xrp.body.asset).toBe('XRP');
  });

  it('switching asset when the request is already opened in Xaman returns that request', async () => {
    const first = await pay('RLUSD');
    cancelReason = 'ALREADY_OPENED';
    const xrp = await pay('XRP');
    expect(xrp.body).toMatchObject({ uuid: first.body.uuid, reused: true, asset: 'RLUSD' });
    expect(create).toHaveBeenCalledTimes(1);
  });

  const feeTx = (delivered: unknown) => ({
    hash: 'B'.repeat(64),
    validated: true,
    TransactionType: 'Payment',
    Account: A,
    Destination: FEE_RX,
    Memos: [{ Memo: { MemoType: hex('platform-fee'), MemoData: hex(JSON.stringify({ invoiceId: 'INV-1' })) } }],
    meta: { TransactionResult: 'tesSUCCESS', delivered_amount: delivered },
  });

  it('an RLUSD fee already on the ledger is recorded and no request is created', async () => {
    sent = [feeTx({ currency: RLUSD_CURRENCY_HEX, issuer: RLUSD_ISSUER, value: '1' })];
    const r = await pay();
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ alreadyPaid: true, txid: 'B'.repeat(64) });
    expect(marked).toEqual(['B'.repeat(64)]);
    expect(create).not.toHaveBeenCalled();
  });

  it('any other successful fee payment on the ledger blocks a second one', async () => {
    sent = [feeTx('500000')];
    const r = await pay();
    expect(r.status).toBe(409);
    expect(marked).toEqual([]);
    expect(create).not.toHaveBeenCalled();
  });

  it('ledger unavailable: no request is created', async () => {
    sent = null;
    expect((await pay()).status).toBe(503);
    expect(create).not.toHaveBeenCalled();
  });

  it('a failed lookup of the previous slot returns 503 and creates nothing', async () => {
    const { feeIdentifier, FEE_SLOT_MS } = await import('../fee-payload-guard');
    const slot = Math.floor(Date.now() / FEE_SLOT_MS) + 1;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(slot * FEE_SLOT_MS - 4 * 60_000); // 4 min before the slot boundary
    const first = await pay();
    expect(first.status).toBe(200);
    vi.setSystemTime(slot * FEE_SLOT_MS + 60_000); // 1 min after: the first request is still live
    failGet.add(feeIdentifier('INV-1', slot - 1, 0));
    const r = await pay();
    expect(r.status).toBe(503);
    expect(create).toHaveBeenCalledTimes(1);
    expect(only()).toHaveLength(1);
  });

  it('already-paid refusal is unchanged', async () => {
    feePaid = true;
    const r = await pay();
    expect(r.status).toBe(409);
    expect(r.body.error).toBe('Platform fee already paid');
    expect(get).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
});
