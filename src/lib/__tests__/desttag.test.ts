import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('server-only', () => ({}));
const inv = vi.hoisted(() => ({ row: null as any, marked: [] as string[], clash: false, recorded: undefined as string | null | undefined, noUpdate: false, lastPayer: null as string | null }));
vi.mock('../dal/invoices', () => ({
  getPayableInvoice: async (id: string, tok: string) => {
    if (tok !== 'TOK' || !inv.row || id !== inv.row.id) { const { DalError } = await import('../dal/core'); throw new DalError(404, 'Invoice not found'); }
    return inv.row;
  },
  markInvoicePaidVerified: async (_id: string, txid: string, _payer?: string | null) => {
    if (inv.clash) { inv.clash = false; const { DalError } = await import('../dal/core'); throw new DalError(409, 'used'); }
    if (inv.noUpdate) return false; inv.marked.push(txid); inv.lastPayer = _payer ?? null; return true;
  },
  getPaymentTxHash: async () => inv.recorded ?? inv.marked[inv.marked.length - 1] ?? null,
}));
vi.mock('../dal/core', async () => {
  class DalError extends Error { constructor(public status: number, m: string) { super(m); } }
  return { DalError, errorStatus: (e: any) => e?.status ?? 500 };
});
import { verifyLedgerTx, isDestinationTag, ledgerCloseMs } from '../dal/verify-payload';
import { scanForTaggedPayment } from '../dal/tag-scan';
import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER } from '../stablecoins';

const R = 'rBobBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const TAG = 123456789;
const H = (c: string) => c.repeat(64);
const xrpTx = (drops: string, o: Record<string, any> = {}) => ({
  hash: o.hash ?? H('A'), validated: true, TransactionType: 'Payment', Destination: o.dest ?? R,
  DestinationTag: o.tag ?? TAG, Amount: drops, close_time_iso: o.at ?? '2026-10-10T18:00:00Z', meta: { TransactionResult: o.result ?? 'tesSUCCESS', delivered_amount: o.delivered ?? drops },
});
const base = { txid: H('A'), invoiceId: 'INV-X', destination: R, usd: 100.5, xrpUsd: 2, memoType: 'ursadefi-invoice' as const };

describe('verifyLedgerTx: DestinationTag match and exchange amount policy', () => {
  it('tag range', () => {
    expect([1, 4294967295, TAG].every(isDestinationTag)).toBe(true);
    for (const b of [0, -1, 4294967296, 1.5, '5', null]) expect(isDestinationTag(b)).toBe(false);
  });
  it('matches by tag when there is no memo; wrong or missing tag is refused', () => {
    expect(verifyLedgerTx(xrpTx('50250000'), { ...base, destinationTag: TAG }).ok).toBe(true);
    expect(verifyLedgerTx(xrpTx('50250000', { tag: TAG + 1 }), { ...base, destinationTag: TAG })).toMatchObject({ ok: false, reason: 'wrong invoice' });
    expect(verifyLedgerTx(xrpTx('50250000'), { ...base, destinationTag: null })).toMatchObject({ ok: false, reason: 'wrong invoice' });
  });
  it('underpayment refused; overpayment accepted only with allowOverpay', () => {
    const e = { ...base, destinationTag: TAG };
    expect(verifyLedgerTx(xrpTx('40000000'), { ...e, allowOverpay: true })).toMatchObject({ ok: false, reason: 'underpaid' });
    expect(verifyLedgerTx(xrpTx('80000000'), { ...e, allowOverpay: true }).ok).toBe(true);
    expect(verifyLedgerTx(xrpTx('80000000'), e).ok).toBe(false); // Xaman path keeps the upper bound
  });
  it('stablecoin by tag: cents equality, or more with allowOverpay; issuer still checked', () => {
    const st = (v: string, iss = RLUSD_ISSUER) => ({ ...xrpTx('0'), Amount: { currency: RLUSD_CURRENCY_HEX, issuer: iss, value: v }, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: { currency: RLUSD_CURRENCY_HEX, issuer: iss, value: v } } });
    const e = { ...base, destinationTag: TAG, xrpUsd: null };
    expect(verifyLedgerTx(st('100.5'), e).ok).toBe(true);
    expect(verifyLedgerTx(st('100.49'), { ...e, allowOverpay: true })).toMatchObject({ reason: 'underpaid' });
    expect(verifyLedgerTx(st('120'), { ...e, allowOverpay: true }).ok).toBe(true);
    expect(verifyLedgerTx(st('120'), e).ok).toBe(false);
    expect(verifyLedgerTx(st('100.5', 'rFakeIssuerXXXXXXXXXXXXXXXXXXXXXX'), e).ok).toBe(false);
  });
});

describe('scanForTaggedPayment (Check for payment)', () => {
  const row = { id: 'INV-X', wallet_address: 'rOwner', receiver: R, status: 'sent', destination_tag: TAG, items: [{ qty: 1, price: 100 }], total: 100.5, created_at: '2026-10-10T17:00:00Z' };
  const deps = (txs: any[] | null) => ({ fetchTaggedPayments: vi.fn(async () => txs), getXrpUsd: async () => 2, getPaymentTxHash: async () => inv.recorded ?? inv.marked[inv.marked.length - 1] ?? null });
  beforeEach(() => { inv.row = { ...row }; inv.marked = []; inv.clash = false; inv.recorded = undefined; inv.noUpdate = false; inv.lastPayer = null; });

  it('token-scoped: wrong token is 404, no ledger call', async () => {
    const d = deps([]);
    await expect(scanForTaggedPayment('INV-X', 'nope', d)).rejects.toMatchObject({ status: 404 });
    expect(d.fetchTaggedPayments).not.toHaveBeenCalled();
  });
  it('finds a validated tagged XRP payment (overpaid) and marks it paid', async () => {
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([xrpTx('60000000')]));
    expect(r).toMatchObject({ paid: true, txid: H('A'), asset: 'XRP', payer: 'human' });
    expect(inv.marked).toEqual([H('A')]);
  });
  it('underpaid -> not paid, nothing marked', async () => {
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([xrpTx('1000000')]));
    expect(r).toMatchObject({ paid: false, reason: 'underpaid', candidates: 1 });
    expect(inv.marked).toEqual([]);
  });
  it('a tx hash already used elsewhere is skipped; the next valid one is used', async () => {
    inv.clash = true;
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([xrpTx('50250000', { hash: H('B') }), xrpTx('50250000', { hash: H('C') })]));
    expect(r).toMatchObject({ paid: true, txid: H('C') });
  });
  it('ledger down -> 503; no tag (0008 not applied) -> 409; not payable -> 409', async () => {
    await expect(scanForTaggedPayment('INV-X', 'TOK', deps(null))).rejects.toMatchObject({ status: 503 });
    inv.row = { ...row, destination_tag: null };
    await expect(scanForTaggedPayment('INV-X', 'TOK', deps([]))).rejects.toMatchObject({ status: 409 });
    inv.row = { ...row, status: 'paid_fee_due' };
    await expect(scanForTaggedPayment('INV-X', 'TOK', deps([]))).rejects.toMatchObject({ status: 409 });
  });
});

describe('SuperGrok F1-F3', () => {
  const row = { id: 'INV-X', wallet_address: 'rOwner', receiver: R, status: 'sent', destination_tag: TAG, items: [{ qty: 1, price: 100 }], total: 100.5, created_at: '2026-10-10T17:00:00Z' };
  const floor = Date.parse(row.created_at) - 5 * 60_000;
  beforeEach(() => { inv.row = { ...row }; inv.marked = []; inv.clash = false; inv.recorded = undefined; inv.noUpdate = false; inv.lastPayer = null; });
  it('F1: tag-only match before created_at-5min (or unknown time) is refused; memo match unaffected', () => {
    const e = { ...base, destinationTag: TAG, allowOverpay: true, notBeforeMs: floor };
    expect(verifyLedgerTx(xrpTx('60000000', { at: '2026-10-10T16:50:00Z' }), e)).toMatchObject({ ok: false, reason: 'payment predates invoice' });
    expect(verifyLedgerTx(xrpTx('60000000', { at: '2026-10-10T16:56:00Z' }), e).ok).toBe(true);
    const noTime = { ...xrpTx('60000000'), close_time_iso: undefined };
    expect(verifyLedgerTx(noTime, e).ok).toBe(false);
    expect(ledgerCloseMs({ date: 0 })).toBe(946684800000);
    const memoHex = (s: string) => Buffer.from(s).toString('hex').toUpperCase();
    const memoTx = { ...xrpTx('50250000', { at: '2020-01-01T00:00:00Z' }), Memos: [{ Memo: { MemoType: memoHex('ursadefi-invoice'), MemoData: memoHex(JSON.stringify({ invoiceId: 'INV-X' })) } }] };
    expect(verifyLedgerTx(memoTx, { ...base, destinationTag: TAG, notBeforeMs: floor }).ok).toBe(true);
  });
  it('F1: fetchTaggedPayments drops txs before the floor', async () => {
    const { fetchTaggedPayments } = await import('../xrpl-tx');
    const mk = (h: string, iso?: string, date?: number) => ({ validated: true, close_time_iso: iso, tx: { hash: h, TransactionType: 'Payment', Destination: R, DestinationTag: TAG, date }, meta: {} });
    const f = (async () => ({ ok: true, json: async () => ({ result: { transactions: [mk('OLD', '2026-10-10T16:00:00Z'), mk('NEW', '2026-10-10T17:30:00Z'), mk('DATE', undefined, Math.floor(Date.parse('2026-10-10T17:30:00Z') / 1000) - 946684800), mk('NONE')] } }) })) as any;
    const out = await fetchTaggedPayments(R, TAG, 200, floor, f);
    expect(out!.map((t) => t.hash)).toEqual(['NEW', 'DATE']);
  });
  it('F2: tag-path XRP uses the locked xrp_amount (no price); price fallback only when missing', async () => {
    const e = { ...base, destinationTag: TAG, allowOverpay: true, xrpUsd: null };
    expect(verifyLedgerTx(xrpTx('30000000'), { ...e, lockedXrp: 30 }).ok).toBe(true);
    expect(verifyLedgerTx(xrpTx('29999999'), { ...e, lockedXrp: 30 })).toMatchObject({ ok: false, reason: 'underpaid' });
    expect(verifyLedgerTx(xrpTx('30000000'), { ...e, lockedXrp: null })).toMatchObject({ pending: true });
    inv.row = { ...row, xrp_amount: 30 };
    const price = vi.fn(async () => 2);
    const r = await scanForTaggedPayment('INV-X', 'TOK', { fetchTaggedPayments: async () => [xrpTx('30000000')], getXrpUsd: price, getPaymentTxHash: async () => H('A') });
    expect(r).toMatchObject({ paid: true });
    expect(price).not.toHaveBeenCalled();
  });
  it('F3: paid only if the row records this txid; otherwise invoice no longer open', async () => {
    inv.recorded = H('Z');
    const r = await scanForTaggedPayment('INV-X', 'TOK', { fetchTaggedPayments: async () => [xrpTx('60000000')], getXrpUsd: async () => 2, getPaymentTxHash: async () => inv.recorded! });
    expect(r).toMatchObject({ paid: false, reason: 'invoice no longer open' });
    inv.noUpdate = true; inv.recorded = null;
    const r2 = await scanForTaggedPayment('INV-X', 'TOK', { fetchTaggedPayments: async () => [xrpTx('60000000')], getXrpUsd: async () => 2, getPaymentTxHash: async () => null });
    expect(r2).toMatchObject({ paid: false, reason: 'invoice no longer open' });
  });
});

describe('0008 migration', () => {
  it('range check, unique index, backfill, default, 0003 lock, in a transaction', async () => {
    const sql = (await import('fs')).readFileSync('supabase/migrations/0008_destination_tag.sql', 'utf8');
    expect(sql).toMatch(/^begin;$/m);
    expect(sql).toMatch(/^commit;$/m);
    expect(sql).toContain('destination_tag between 1 and 4294967295');
    expect(sql).toContain('create unique index if not exists invoices_destination_tag_key on public.invoices (destination_tag)');
    expect(sql).toContain('add column if not exists paid_manually_at timestamptz');
    expect(sql).toContain('revoke all on table public.invoices from public, anon, authenticated');
  });
});
