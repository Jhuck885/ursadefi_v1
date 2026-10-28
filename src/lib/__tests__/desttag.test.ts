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
vi.mock('../xrp-price', () => ({ getXrpUsdAtLedger: async () => null, claimXrpValuation: async () => true }));
import { verifyLedgerTx, isDestinationTag, ledgerCloseMs } from '../dal/verify-payload';
import { scanForTaggedPayment } from '../dal/tag-scan';
import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER, USDC_CURRENCY_HEX, USDC_ISSUER } from '../stablecoins';

const R = 'rBobBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const TAG = 123456789;
const H = (c: string) => c.repeat(64);
const rl = (v: string) => ({ currency: RLUSD_CURRENCY_HEX, issuer: RLUSD_ISSUER, value: v });
// RLUSD payment by tag.
const tx = (value: string, o: Record<string, any> = {}) => ({
  hash: o.hash ?? H('A'), validated: true, TransactionType: 'Payment', Destination: o.dest ?? R,
  DestinationTag: o.tag ?? TAG, Amount: rl(value), close_time_iso: o.at ?? '2026-10-10T18:00:00Z', meta: { TransactionResult: o.result ?? 'tesSUCCESS', delivered_amount: o.delivered ?? rl(value) },
});
const xrpTx = (drops: string, o: Record<string, any> = {}) => ({ ...tx('0', o), Amount: drops, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: drops } });
const base = { txid: H('A'), invoiceId: 'INV-X', destination: R, usd: 100.5, memoType: 'ursadefi-invoice' as const };

describe('verifyLedgerTx: DestinationTag match and exchange amount policy', () => {
  it('tag range', () => {
    expect([1, 4294967295, TAG].every(isDestinationTag)).toBe(true);
    for (const b of [0, -1, 4294967296, 1.5, '5', null]) expect(isDestinationTag(b)).toBe(false);
  });
  it('matches by tag when there is no memo; wrong or missing tag is refused', () => {
    expect(verifyLedgerTx(tx('100.5'), { ...base, destinationTag: TAG }).ok).toBe(true);
    expect(verifyLedgerTx(tx('100.5', { tag: TAG + 1 }), { ...base, destinationTag: TAG })).toMatchObject({ ok: false, reason: 'wrong invoice' });
    expect(verifyLedgerTx(tx('100.5'), { ...base, destinationTag: null })).toMatchObject({ ok: false, reason: 'wrong invoice' });
  });
  it('underpayment refused; overpayment accepted only with allowOverpay', () => {
    const e = { ...base, destinationTag: TAG };
    expect(verifyLedgerTx(tx('50'), { ...e, allowOverpay: true })).toMatchObject({ ok: false, reason: 'underpaid' });
    expect(verifyLedgerTx(tx('160'), { ...e, allowOverpay: true }).ok).toBe(true);
    expect(verifyLedgerTx(tx('160'), e).ok).toBe(false); // Xaman path keeps the upper bound
  });
  it('stablecoin by tag: cents equality, or more with allowOverpay; issuer still checked', () => {
    const st = (v: string, iss = RLUSD_ISSUER) => ({ ...tx('0'), Amount: { currency: RLUSD_CURRENCY_HEX, issuer: iss, value: v }, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: { currency: RLUSD_CURRENCY_HEX, issuer: iss, value: v } } });
    const e = { ...base, destinationTag: TAG };
    expect(verifyLedgerTx(st('100.5'), e).ok).toBe(true);
    expect(verifyLedgerTx(st('100.49'), { ...e, allowOverpay: true })).toMatchObject({ reason: 'underpaid' });
    expect(verifyLedgerTx(st('120'), { ...e, allowOverpay: true }).ok).toBe(true);
    expect(verifyLedgerTx(st('120'), e).ok).toBe(false);
    expect(verifyLedgerTx(st('100.5', 'rFakeIssuerXXXXXXXXXXXXXXXXXXXXXX'), e).ok).toBe(false);
  });
});

describe('scanForTaggedPayment (Check for payment)', () => {
  const row = { id: 'INV-X', wallet_address: 'rOwner', receiver: R, status: 'sent', destination_tag: TAG, items: [{ qty: 1, price: 100 }], total: 100.5, created_at: '2026-10-10T17:00:00Z' };
  const deps = (txs: any[] | null) => ({ fetchTaggedPayments: vi.fn(async () => txs), getPaymentTxHash: async () => inv.recorded ?? inv.marked[inv.marked.length - 1] ?? null, getXrpUsdAtLedger: async () => null, claimXrpValuation: async () => true });
  beforeEach(() => { inv.row = { ...row }; inv.marked = []; inv.clash = false; inv.recorded = undefined; inv.noUpdate = false; inv.lastPayer = null; });

  it('token-scoped: wrong token is 404, no ledger call', async () => {
    const d = deps([]);
    await expect(scanForTaggedPayment('INV-X', 'nope', d)).rejects.toMatchObject({ status: 404 });
    expect(d.fetchTaggedPayments).not.toHaveBeenCalled();
  });
  it('finds a validated tagged RLUSD payment (overpaid) and marks it paid', async () => {
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([tx('120')]));
    expect(r).toEqual({ paid: true, txid: H('A'), asset: 'RLUSD', payer: 'human' });
    expect(inv.marked).toEqual([H('A')]);
  });
  it('underpaid -> not paid, nothing marked', async () => {
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([tx('1')]));
    expect(r).toMatchObject({ paid: false, reason: 'underpaid', candidates: 1 });
    expect(inv.marked).toEqual([]);
  });
  it('a tx hash already used elsewhere is skipped; the next valid one is used', async () => {
    inv.clash = true;
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([tx('100.5', { hash: H('B') }), tx('100.5', { hash: H('C') })]));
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
    expect(verifyLedgerTx(tx('120', { at: '2026-10-10T16:50:00Z' }), e)).toMatchObject({ ok: false, reason: 'payment predates invoice' });
    expect(verifyLedgerTx(tx('120', { at: '2026-10-10T16:56:00Z' }), e).ok).toBe(true);
    const noTime = { ...tx('120'), close_time_iso: undefined };
    expect(verifyLedgerTx(noTime, e).ok).toBe(false);
    expect(ledgerCloseMs({ date: 0 })).toBe(946684800000);
    const memoHex = (s: string) => Buffer.from(s).toString('hex').toUpperCase();
    const memoTx = { ...tx('100.5', { at: '2020-01-01T00:00:00Z' }), Memos: [{ Memo: { MemoType: memoHex('ursadefi-invoice'), MemoData: memoHex(JSON.stringify({ invoiceId: 'INV-X' })) } }] };
    expect(verifyLedgerTx(memoTx, { ...base, destinationTag: TAG, notBeforeMs: floor }).ok).toBe(true);
  });
  it('F1: fetchTaggedPayments drops txs before the floor', async () => {
    const { fetchTaggedPayments } = await import('../xrpl-tx');
    const mk = (h: string, iso?: string, date?: number) => ({ validated: true, close_time_iso: iso, tx: { hash: h, TransactionType: 'Payment', Destination: R, DestinationTag: TAG, date }, meta: {} });
    const f = (async () => ({ ok: true, json: async () => ({ result: { transactions: [mk('OLD', '2026-10-10T16:00:00Z'), mk('NEW', '2026-10-10T17:30:00Z'), mk('DATE', undefined, Math.floor(Date.parse('2026-10-10T17:30:00Z') / 1000) - 946684800), mk('NONE')] } }) })) as any;
    const out = await fetchTaggedPayments(R, TAG, 200, floor, f);
    expect(out!.map((t) => t.hash)).toEqual(['NEW', 'DATE']);
  });
  it('USDC by tag is refused; XRP needs a ledger price (none -> pending, never marked)', async () => {
    expect(verifyLedgerTx(xrpTx('999000000'), { ...base, destinationTag: TAG, allowOverpay: true })).toMatchObject({ ok: false, reason: 'XRP needs a server quote' });
    let r = await scanForTaggedPayment('INV-X', 'TOK', { fetchTaggedPayments: async () => [xrpTx('999000000')], getPaymentTxHash: async () => H('A'), getXrpUsdAtLedger: async () => null, claimXrpValuation: async () => true });
    expect(r).toMatchObject({ paid: false, reason: expect.stringMatching(/ledger price is not available/) });
    const usdc = { ...tx('100.5'), Amount: { currency: USDC_CURRENCY_HEX, issuer: USDC_ISSUER, value: '100.5' }, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: { currency: USDC_CURRENCY_HEX, issuer: USDC_ISSUER, value: '100.5' } } };
    r = await scanForTaggedPayment('INV-X', 'TOK', { fetchTaggedPayments: async () => [usdc], getPaymentTxHash: async () => H('A'), getXrpUsdAtLedger: async () => ({ price: 2, ledgerIndex: 1, minDepthUsd: 1e9 }), claimXrpValuation: async () => true });
    expect(r).toMatchObject({ paid: false, reason: 'only RLUSD or XRP payments are accepted' });
    expect(inv.marked).toEqual([]);
  });
  it('F3: paid only if the row records this txid; otherwise invoice no longer open', async () => {
    inv.recorded = H('Z');
    const r = await scanForTaggedPayment('INV-X', 'TOK', { fetchTaggedPayments: async () => [tx('120')], getPaymentTxHash: async () => inv.recorded!, getXrpUsdAtLedger: async () => null, claimXrpValuation: async () => true });
    expect(r).toMatchObject({ paid: false, reason: 'invoice no longer open' });
    inv.noUpdate = true; inv.recorded = null;
    const r2 = await scanForTaggedPayment('INV-X', 'TOK', { fetchTaggedPayments: async () => [tx('120')], getPaymentTxHash: async () => null, getXrpUsdAtLedger: async () => null, claimXrpValuation: async () => true });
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

describe('tag path: XRP valued at the payment ledger price', () => {
  const row = { id: 'INV-X', wallet_address: 'rOwner', receiver: R, status: 'sent', destination_tag: TAG, items: [{ qty: 1, price: 25 }], total: 25.13, created_at: '2026-10-10T17:00:00Z' };
  beforeEach(() => { inv.row = { ...row }; inv.marked = []; inv.clash = false; inv.recorded = undefined; inv.noUpdate = false; inv.lastPayer = null; });
  const run = (txs: any[], price: number | null, seen: number[] = [], o: { depth?: number; claim?: boolean } = {}) =>
    scanForTaggedPayment('INV-X', 'TOK', {
      fetchTaggedPayments: async () => txs,
      getPaymentTxHash: async () => inv.marked[inv.marked.length - 1] ?? null,
      getXrpUsdAtLedger: async (l: number) => { seen.push(l); return price === null ? null : { price, ledgerIndex: l, minDepthUsd: o.depth ?? 1e9 }; },
      claimXrpValuation: async () => o.claim ?? true,
    });
  const x = (drops: string, o: Record<string, any> = {}) => ({ ...xrpTx(drops, o), ledger_index: o.ledger ?? 99_000_000 });

  it('minDropsFor: exact ceil, no tolerance', async () => {
    const { minDropsFor } = await import('../dal/tag-scan');
    expect(minDropsFor(25.13, 2.5)).toBe(10_052_000);
    expect(minDropsFor(25.13, 3)).toBe(8_376_667); // 8.3766666.. -> rounded up
    expect(minDropsFor(25.13, 0)).toBeNull();
    expect(minDropsFor(0, 2)).toBeNull();
  });
  it('exact XRP at the ledger price is paid; price looked up at the tx\'s own ledger', async () => {
    const seen: number[] = [];
    const r = await run([x('10052000', { ledger: 98_765_432 })], 2.5, seen);
    expect(r).toMatchObject({ paid: true, asset: 'XRP', price: 2.5, payer: 'human' });
    expect(seen).toEqual([98_765_432]);
    expect(inv.marked).toEqual([H('A')]);
  });
  it('one drop short is underpaid with the received amount and shortfall', async () => {
    const r = await run([x('10051999')], 2.5);
    expect(r).toMatchObject({ paid: false, reason: 'underpaid', shortfall: { asset: 'XRP', received: '10.051999', receivedUsd: 25.12, shortUsd: 0.01, price: 2.5 } });
    expect(inv.marked).toEqual([]);
  });
  it('VERT\'s Kraken-size payment (17.942858 XRP) at $1.41 covers $25.13; at $1.40 it is a hair short ($0.01)', async () => {
    expect(await run([x('17942858')], 1.41)).toMatchObject({ paid: true });
    inv.marked = [];
    expect(await run([x('17942858')], 1.4)).toMatchObject({ paid: false, shortfall: { shortUsd: 0.01 } });
  });
  it('overpaid XRP is accepted', async () => {
    expect(await run([x('50000000')], 2.5)).toMatchObject({ paid: true });
  });
  it('price checks fail at every anchor -> not paid, retried later (never priced live)', async () => {
    expect(await run([x('50000000')], null)).toMatchObject({ paid: false, reason: expect.stringMatching(/will retry/) });
    expect(inv.marked).toEqual([]);
  });
  it('structural checks run before pricing: failed tx, predating tx, wrong tag', async () => {
    const seen: number[] = [];
    const failed = { ...x('50000000'), meta: { TransactionResult: 'tecPATH_DRY', delivered_amount: '50000000' } };
    expect(await run([failed], 2.5, seen)).toMatchObject({ paid: false });
    expect(await run([x('50000000', { at: '2026-10-10T16:00:00Z' })], 2.5, seen)).toMatchObject({ paid: false, reason: 'payment predates invoice' });
    expect(seen).toEqual([]);
  });
  it('an underpaid tx and a later full tx: the full one pays', async () => {
    expect(await run([x('1000000', { hash: H('B') }), x('10052000', { hash: H('C') })], 2.5)).toMatchObject({ paid: true, txid: H('C') });
  });
  it('at most MAX_XRP_VALUATIONS ledger valuations per check', async () => {
    const seen: number[] = [];
    const txs = [1, 2, 3, 4, 5].map((i) => x('1000', { hash: H(String(i)), ledger: 99_000_000 + i }));
    await run(txs, 2.5, seen);
    expect(seen).toHaveLength(3);
  });
  it('R1: depth below 10x the invoice at any reading -> pending, never marked; at 10x -> paid', async () => {
    expect(await run([x('50000000')], 2.5, [], { depth: 251.29 })).toMatchObject({ paid: false, reason: expect.stringMatching(/too thin.*will retry/) });
    expect(inv.marked).toEqual([]);
    expect(await run([x('50000000')], 2.5, [], { depth: 251.3 })).toMatchObject({ paid: true });
  });
  it('F1: per-invoice valuation limit -> pending, no ledger reads', async () => {
    const seen: number[] = [];
    expect(await run([x('50000000')], 2.5, seen, { claim: false })).toMatchObject({ paid: false, reason: expect.stringMatching(/will retry/) });
    expect(seen).toEqual([]);
  });
  it('F1: claimXrpValuation uses a shared per-invoice key (1 per 60 s) and fails closed', async () => {
    const { XRP_VALUATION_LIMIT, XRP_VALUATION_PREFIX } = await import('../auth-store');
    expect(XRP_VALUATION_LIMIT).toEqual({ max: 1, windowSec: 60, lockoutSec: 0 });
    expect(XRP_VALUATION_PREFIX).toBe('xrpval:');
  });
  it('F2: RLUSD sub-cent / exponent forms on the tag path', async () => {
    for (const v of ['25.1399', '2.513e1', '25.13', '2513e-2']) { inv.marked = []; expect(await run([tx(v)], null)).toMatchObject({ paid: true }); }
    inv.marked = [];
    expect(await run([tx('25.129999')], null)).toMatchObject({ paid: false, shortfall: { received: '25.12', shortUsd: 0.01 } });
    // Xaman path stays exact cents
    expect(verifyLedgerTx(tx('25.1399'), { ...base, usd: 25.13, destinationTag: TAG }).ok).toBe(false);
  });
  it('RLUSD underpay reports its shortfall too', async () => {
    expect(await run([tx('25.00')], 2.5)).toMatchObject({ paid: false, shortfall: { asset: 'RLUSD', received: '25.00', shortUsd: 0.13 } });
  });
});
