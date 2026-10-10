import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('server-only', () => ({}));
const inv = vi.hoisted(() => ({ row: null as any, marked: [] as string[], clash: false }));
vi.mock('../dal/invoices', () => ({
  getPayableInvoice: async (id: string, tok: string) => {
    if (tok !== 'TOK' || !inv.row || id !== inv.row.id) { const { DalError } = await import('../dal/core'); throw new DalError(404, 'Invoice not found'); }
    return inv.row;
  },
  markInvoicePaidVerified: async (_id: string, txid: string) => {
    if (inv.clash) { inv.clash = false; const { DalError } = await import('../dal/core'); throw new DalError(409, 'used'); }
    inv.marked.push(txid); return true;
  },
}));
vi.mock('../dal/core', async () => {
  class DalError extends Error { constructor(public status: number, m: string) { super(m); } }
  return { DalError, errorStatus: (e: any) => e?.status ?? 500 };
});
import { verifyLedgerTx, isDestinationTag } from '../dal/verify-payload';
import { scanForTaggedPayment } from '../dal/tag-scan';
import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER } from '../stablecoins';

const R = 'rBobBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const TAG = 123456789;
const H = (c: string) => c.repeat(64);
const xrpTx = (drops: string, o: Record<string, any> = {}) => ({
  hash: o.hash ?? H('A'), validated: true, TransactionType: 'Payment', Destination: o.dest ?? R,
  DestinationTag: o.tag ?? TAG, Amount: drops, meta: { TransactionResult: o.result ?? 'tesSUCCESS', delivered_amount: o.delivered ?? drops },
});
const base = { txid: H('A'), invoiceId: 'INV-X', destination: R, usd: 101, xrpUsd: 2, memoType: 'ursadefi-invoice' as const };

describe('verifyLedgerTx: DestinationTag match and exchange amount policy', () => {
  it('tag range', () => {
    expect([1, 4294967295, TAG].every(isDestinationTag)).toBe(true);
    for (const b of [0, -1, 4294967296, 1.5, '5', null]) expect(isDestinationTag(b)).toBe(false);
  });
  it('matches by tag when there is no memo; wrong or missing tag is refused', () => {
    expect(verifyLedgerTx(xrpTx('50500000'), { ...base, destinationTag: TAG }).ok).toBe(true);
    expect(verifyLedgerTx(xrpTx('50500000', { tag: TAG + 1 }), { ...base, destinationTag: TAG })).toMatchObject({ ok: false, reason: 'wrong invoice' });
    expect(verifyLedgerTx(xrpTx('50500000'), { ...base, destinationTag: null })).toMatchObject({ ok: false, reason: 'wrong invoice' });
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
    expect(verifyLedgerTx(st('101'), e).ok).toBe(true);
    expect(verifyLedgerTx(st('100.99'), { ...e, allowOverpay: true })).toMatchObject({ reason: 'underpaid' });
    expect(verifyLedgerTx(st('120'), { ...e, allowOverpay: true }).ok).toBe(true);
    expect(verifyLedgerTx(st('120'), e).ok).toBe(false);
    expect(verifyLedgerTx(st('101', 'rFakeIssuerXXXXXXXXXXXXXXXXXXXXXX'), e).ok).toBe(false);
  });
});

describe('scanForTaggedPayment (Check for payment)', () => {
  const row = { id: 'INV-X', wallet_address: 'rOwner', receiver: R, status: 'sent', destination_tag: TAG, items: [{ qty: 1, price: 100 }], total: 101 };
  const deps = (txs: any[] | null) => ({ fetchTaggedPayments: vi.fn(async () => txs), getXrpUsd: async () => 2 });
  beforeEach(() => { inv.row = { ...row }; inv.marked = []; inv.clash = false; });

  it('token-scoped: wrong token is 404, no ledger call', async () => {
    const d = deps([]);
    await expect(scanForTaggedPayment('INV-X', 'nope', d)).rejects.toMatchObject({ status: 404 });
    expect(d.fetchTaggedPayments).not.toHaveBeenCalled();
  });
  it('finds a validated tagged XRP payment (overpaid) and marks it paid', async () => {
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([xrpTx('60000000')]));
    expect(r).toEqual({ paid: true, txid: H('A'), asset: 'XRP' });
    expect(inv.marked).toEqual([H('A')]);
  });
  it('underpaid -> not paid, nothing marked', async () => {
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([xrpTx('1000000')]));
    expect(r).toMatchObject({ paid: false, reason: 'underpaid', candidates: 1 });
    expect(inv.marked).toEqual([]);
  });
  it('a tx hash already used elsewhere is skipped; the next valid one is used', async () => {
    inv.clash = true;
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([xrpTx('50500000', { hash: H('B') }), xrpTx('50500000', { hash: H('C') })]));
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
