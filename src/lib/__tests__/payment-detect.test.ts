import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('server-only', () => ({}));
import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER, USDC_CURRENCY_HEX, USDC_ISSUER } from '../stablecoins';
import { matchInboundPayments } from '../payment-detect';

const R = 'rs6nu5gcDn6HYLzd6HCFNLp6UjXDyYYTQi';
const tfPartialPayment = 0x00020000;
const pay = (o: Record<string, any> = {}) => ({
  TransactionType: 'Payment',
  Account: 'rnJrjec2vrTJAAQUTMTjj7U6xdXrk9N4mT',
  Destination: R,
  Amount: o.Amount ?? '18035700',
  Flags: o.Flags ?? 0,
  hash: 'H'.repeat(64),
  date: 844996930,
  validated: o.validated ?? true,
  meta: { TransactionResult: o.result ?? 'tesSUCCESS', delivered_amount: 'delivered' in o ? o.delivered : o.Amount ?? '18035700' },
});
const X = { receiver: R, asset: 'XRP' as const, min: 18.0357 * 0.98, max: 18.0357 * 1.02 };
const rl = (value: string, issuer = RLUSD_ISSUER, currency = RLUSD_CURRENCY_HEX) => ({ currency, issuer, value });

describe('matchInboundPayments uses delivered_amount, validated, tesSUCCESS', () => {
  it('a full XRP payment matches', () => {
    const m = matchInboundPayments([pay()], X);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ amount: 18.0357, assetId: 'XRP' });
  });
  it('tfPartialPayment: Amount says full, delivered is 1 drop -> no match', () => {
    expect(matchInboundPayments([pay({ Flags: tfPartialPayment, Amount: '18035700', delivered: '1' })], X)).toEqual([]);
  });
  it('RLUSD partial payment with inflated Amount -> no match', () => {
    const e = { receiver: R, asset: 'RLUSD' as const, min: 25.25 * 0.99, max: 25.25 * 1.01 };
    expect(matchInboundPayments([pay({ Flags: tfPartialPayment, Amount: rl('25.25'), delivered: rl('0.01') })], e)).toEqual([]);
    expect(matchInboundPayments([pay({ Amount: rl('25.25') })], e)).toHaveLength(1);
  });
  it('unvalidated, failed (tec), missing or unavailable delivered_amount -> no match', () => {
    expect(matchInboundPayments([pay({ validated: false })], X)).toEqual([]);
    expect(matchInboundPayments([pay({ result: 'tecPATH_PARTIAL' })], X)).toEqual([]);
    expect(matchInboundPayments([pay({ delivered: undefined })], X)).toEqual([]);
    expect(matchInboundPayments([pay({ delivered: 'unavailable' })], X)).toEqual([]);
  });
  it('wrong RLUSD issuer, USDC, wrong destination -> no match', () => {
    const e = { receiver: R, asset: 'RLUSD' as const, min: 25, max: 26 };
    expect(matchInboundPayments([pay({ Amount: rl('25.25', 'rFakeIssuerXXXXXXXXXXXXXXXXXXXXXX') })], e)).toEqual([]);
    expect(matchInboundPayments([pay({ Amount: rl('25.25', USDC_ISSUER, USDC_CURRENCY_HEX) })], e)).toEqual([]);
    expect(matchInboundPayments([{ ...pay(), Destination: 'rOther' }], X)).toEqual([]);
  });
});

let txs: any[] | null = [];
let originOk = true;
vi.mock('@/lib/xrpl-tx', () => ({ fetchInboundPayments: async () => txs }));
vi.mock('@/lib/session', async (orig) => {
  const m = await orig<typeof import('../session')>();
  return { ...m, assertSameOrigin: () => { if (!originOk) throw new m.OriginError(); } };
});
const post = async (body: unknown) => {
  const { POST } = await import('../../app/api/payments/detect/route');
  return POST(new Request('https://www.ursadefi.com/api/payments/detect', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://www.ursadefi.com' }, body: JSON.stringify(body) }) as any);
};

describe('/api/payments/detect', () => {
  beforeEach(() => {
    txs = [];
    originOk = true;
  });
  it('partial payment is not detected; a client tolerance is ignored', async () => {
    txs = [pay({ Flags: tfPartialPayment, delivered: '1000000' })];
    const r = await (await post({ receiver: R, xrpAmount: 18.0357, tolerance: 0.99 })).json();
    expect(r.detected).toBe(false);
    expect(r.tolerance).toBe(0.02);
  });
  it('full payment is detected', async () => {
    txs = [pay()];
    expect((await (await post({ receiver: R, xrpAmount: 18.0357 })).json()).detected).toBe(true);
  });
  it('USDC asset 400; cross-origin 403; ledger down 503', async () => {
    expect((await post({ receiver: R, amount: 25, assetId: 'USDC' })).status).toBe(400);
    txs = null;
    expect((await post({ receiver: R, xrpAmount: 1 })).status).toBe(503);
    originOk = false;
    expect((await post({ receiver: R, xrpAmount: 1 })).status).toBe(403);
  });
});
