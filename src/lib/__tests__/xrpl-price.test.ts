import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('server-only', () => ({}));
import { PRICE_LIMITS as L, ammDepthUsd, checkReading, evaluateReadings, parseAmm, parseBook, type Reading } from '../xrpl-price-core';
import { RLUSD_CURRENCY_HEX as HEX, RLUSD_ISSUER as ISS, USDC_CURRENCY_HEX, USDC_ISSUER } from '../stablecoins';

const rl = (v: number | string) => ({ currency: HEX, issuer: ISS, value: String(v) });
const drops = (xrp: number) => String(Math.round(xrp * 1e6));
// Pool ~ $2.5M at 1.40; book 1.399 / 1.401 with $20k each side.
const reading = (o: Partial<{ px: number; ask: number; bid: number; askUsd: number; bidUsd: number; poolUsd: number; at: number; li: number }> = {}): Reading => {
  const px = o.px ?? 1.4, poolUsd = o.poolUsd ?? 2_500_000;
  return {
    ledgerIndex: o.li ?? 100,
    closeMs: o.at ?? 0,
    amm: { xrp: poolUsd / px, rlusd: poolUsd },
    asks: [{ price: o.ask ?? 1.401, usd: o.askUsd ?? 20_000 }],
    bids: [{ price: o.bid ?? 1.399, usd: o.bidUsd ?? 20_000 }],
  };
};
const window5 = (f: (i: number) => Partial<Parameters<typeof reading>[0]> = () => ({})) =>
  Array.from({ length: 5 }, (_, i) => reading({ at: 100_000 - i * 10_000, li: 100 - i * 3, ...f(i) }));

describe('thresholds (proposed values, VERT to confirm)', () => {
  it('are the documented constants', () => {
    expect(L).toMatchObject({
      READINGS: 5, LEDGER_STEP: 3, MIN_SPAN_MS: 20_000, MAX_SPAN_MS: 90_000,
      MAX_AMM_BOOK_DIVERGENCE: 0.02, MAX_SPREAD: 0.01, DEPTH_BAND: 0.02, MIN_DEPTH_USD: 10_000,
      MAX_MOVE_IN_WINDOW: 0.015, MAX_MOVE_VS_BASELINE: 0.03, BASELINE_MAX_AGE_MS: 600_000, CACHE_MS: 30_000,
    });
  });
});

describe('parsing (mainnet RLUSD only)', () => {
  it('AMM: XRP + RLUSD in either order; other issuers refused', () => {
    expect(parseAmm({ amm: { amount: drops(1000), amount2: rl(1400) } }, HEX, ISS)).toEqual({ xrp: 1000, rlusd: 1400 });
    expect(parseAmm({ amm: { amount2: drops(1000), amount: rl(1400) } }, HEX, ISS)).toEqual({ xrp: 1000, rlusd: 1400 });
    expect(parseAmm({ amm: { amount: drops(1000), amount2: { currency: HEX, issuer: 'rFake', value: '1400' } } }, HEX, ISS)).toBeNull();
    expect(parseAmm({ amm: { amount: drops(1000), amount2: { currency: USDC_CURRENCY_HEX, issuer: USDC_ISSUER, value: '1400' } } }, HEX, ISS)).toBeNull();
    expect(parseAmm({}, HEX, ISS)).toBeNull();
  });
  it('book: funded amounts, sorted best first, wrong issuer ignored', () => {
    const asks = parseBook([
      { TakerGets: drops(100), TakerPays: rl(141) },
      { TakerGets: drops(100), TakerPays: rl(140.1), taker_gets_funded: drops(50), taker_pays_funded: rl(70.05) },
      { TakerGets: drops(100), TakerPays: { currency: HEX, issuer: 'rFake', value: '1' } },
    ], 'ask', HEX, ISS);
    expect(asks.map((a) => +a.price.toFixed(4))).toEqual([1.401, 1.41]);
    expect(asks[0].usd).toBeCloseTo(70.05);
    const bids = parseBook([{ TakerGets: rl(139), TakerPays: drops(100) }, { TakerGets: rl(139.9), TakerPays: drops(100) }], 'bid', HEX, ISS);
    expect(bids.map((b) => +b.price.toFixed(4))).toEqual([1.399, 1.39]);
  });
  it('AMM depth: constant product', () => {
    const d = ammDepthUsd({ xrp: 1_000_000, rlusd: 1_400_000 }, 0.02);
    expect(d.up).toBeCloseTo(1_400_000 * (Math.sqrt(1.02) - 1));
    expect(d.down).toBeCloseTo(1_400_000 * (1 - Math.sqrt(0.98)));
  });
});

describe('per-reading safeguards', () => {
  it('a healthy reading passes; price = mean(AMM, book mid)', () => {
    const c = checkReading(reading());
    expect(c.ok).toBe(true);
    expect((c as any).price).toBeCloseTo(1.4);
  });
  it('spread just under 1% passes, over 1% refused', () => {
    expect(checkReading(reading({ ask: 1.4069, bid: 1.3931 })).ok).toBe(true);
    expect(checkReading(reading({ ask: 1.408, bid: 1.392 }))).toEqual({ ok: false, reason: 'spread too wide' });
  });
  it('AMM vs book mid over 2% refused', () => {
    expect(checkReading(reading({ px: 1.43 }))).toEqual({ ok: false, reason: 'AMM and order book disagree' });
    expect(checkReading(reading({ px: 1.425 })).ok).toBe(true);
  });
  it('depth below $10k on a side refused (book + AMM)', () => {
    expect(checkReading(reading({ poolUsd: 100_000, askUsd: 1_000 }))).toEqual({ ok: false, reason: 'not enough depth near the mid' });
    expect(checkReading(reading({ poolUsd: 100_000, askUsd: 9_500, bidUsd: 9_500 })).ok).toBe(true); // ~990 AMM + 9500 book
  });
  it('empty, crossed or missing pool refused', () => {
    expect(checkReading({ ...reading(), asks: [] }).ok).toBe(false);
    expect(checkReading(reading({ ask: 1.39, bid: 1.41 }))).toEqual({ ok: false, reason: 'crossed book' });
    expect(checkReading({ ...reading(), amm: { xrp: 0, rlusd: 1 } }).ok).toBe(false);
  });
});

describe('window safeguards', () => {
  it('5 good readings over 40 s -> median', () => {
    const v = evaluateReadings(window5(), null, 0);
    expect(v).toMatchObject({ ok: true, readings: 5, spanMs: 40_000, ledgerIndex: 100 });
    expect((v as any).price).toBeCloseTo(1.4);
  });
  it('median resists one outlier reading inside the per-reading limits', () => {
    const v = evaluateReadings(window5((i) => (i === 3 ? { px: 1.41, ask: 1.411, bid: 1.409 } : {})), null, 0);
    expect((v as any).price).toBeCloseTo(1.4);
  });
  it('any failing reading fails the whole price', () => {
    expect(evaluateReadings(window5((i) => (i === 2 ? { ask: 1.5, bid: 1.3 } : {})), null, 0)).toEqual({ ok: false, reason: 'spread too wide' });
  });
  it('too few readings, or a window outside 20–90 s, refused', () => {
    expect(evaluateReadings(window5().slice(0, 4), null, 0).ok).toBe(false);
    expect(evaluateReadings(window5().map((r, i) => ({ ...r, closeMs: 100_000 - i * 4_000 })), null, 0)).toEqual({ ok: false, reason: 'reading window out of range' });
    expect(evaluateReadings(window5().map((r, i) => ({ ...r, closeMs: 100_000 - i * 30_000 })), null, 0)).toEqual({ ok: false, reason: 'reading window out of range' });
  });
  it('newest reading > 1.5% from the window median refused', () => {
    const fast = window5((i) => (i === 0 ? { px: 1.425, ask: 1.4255, bid: 1.4245 } : {}));
    expect(evaluateReadings(fast, null, 0)).toEqual({ ok: false, reason: 'price moving too fast' });
  });
  it('median > 3% from a recent baseline refused; old baseline ignored', () => {
    expect(evaluateReadings(window5(), { price: 1.3, at: 0 }, 60_000)).toEqual({ ok: false, reason: 'price moved too far from the recent baseline' });
    expect(evaluateReadings(window5(), { price: 1.37, at: 0 }, 60_000).ok).toBe(true);
    expect(evaluateReadings(window5(), { price: 1.3, at: 0 }, 11 * 60_000).ok).toBe(true);
  });
});

describe('getXrpUsd (ledger reads)', () => {
  const net = vi.hoisted(() => ({ n: 'mainnet' }));
  vi.mock('../xrpl-network', () => ({ serverXrplNetwork: () => ({ network: net.n, rpcUrl: 'https://rpc.example' }) }));
  const TOP = 1000;
  let bad: ((m: string, p: any) => any) | null = null;
  const urls: string[] = [];
  let down: string[] = [];
  const fake = (async (_u: string, init: any) => {
    urls.push(_u);
    if (down.includes(_u)) throw new Error('down');
    const body = JSON.parse(init.body);
    const m = body.method, p = body.params[0];
    const li = p.ledger_index === 'validated' ? TOP : p.ledger_index;
    let result: any;
    if (m === 'ledger') result = { validated: true, ledger_index: li, ledger: { ledger_index: li, close_time_iso: new Date(1_800_000_000_000 - (TOP - li) * 3_500).toISOString() } };
    if (m === 'amm_info') result = { validated: true, ledger_index: li, amm: { amount: drops(1_785_585), amount2: rl(2_500_000) } };
    if (m === 'book_offers') {
      const ask = typeof p.taker_gets?.currency === 'string' && p.taker_gets.currency === 'XRP';
      result = { validated: true, ledger_index: li, offers: ask ? [{ TakerGets: drops(10_000), TakerPays: rl(14_006) }] : [{ TakerGets: rl(13_994), TakerPays: drops(10_000) }] };
    }
    if (bad) result = bad(m, { ...result }) ?? result;
    return { ok: true, json: async () => ({ result }) };
  }) as any;
  beforeEach(async () => {
    bad = null;
    down = [];
    urls.length = 0;
    net.n = 'mainnet';
    (await import('../xrp-price')).__resetXrpPriceCache();
    (await import('../xrp-price')).__resetAtLedgerCache();
  });
  it('validated ledgers L, L-3 .. L-12 -> price', async () => {
    const { getXrpPriceVerdict } = await import('../xrp-price');
    const v = await getXrpPriceVerdict(fake, 0);
    expect(v).toMatchObject({ ok: true, readings: 5, ledgerIndex: TOP, spanMs: 12 * 3_500 });
    expect((v as any).price).toBeCloseTo(1.4, 3);
  });
  it('an unvalidated or wrong-ledger response, an RPC error, or testnet -> refused (null)', async () => {
    const { getXrpUsd, __resetXrpPriceCache } = await import('../xrp-price');
    bad = (m, r) => (m === 'amm_info' && r.ledger_index === TOP - 6 ? { ...r, validated: false } : r);
    expect(await getXrpUsd(fake)).toBeNull();
    __resetXrpPriceCache();
    bad = (m, r) => (m === 'book_offers' ? { ...r, ledger_index: r.ledger_index + 1 } : r);
    expect(await getXrpUsd(fake)).toBeNull();
    __resetXrpPriceCache();
    bad = (m) => (m === 'ledger' ? { error: 'lgrNotFound' } : null);
    expect(await getXrpUsd(fake)).toBeNull();
    __resetXrpPriceCache();
    bad = null;
    net.n = 'testnet';
    expect(await getXrpUsd(fake)).toBeNull();
  });
  it('getXrpUsdAtLedger: prices at the given ledger (L, L-3..L-12), no live baseline, cached per ledger', async () => {
    const { getXrpUsdAtLedger, __resetAtLedgerCache } = await import('../xrp-price');
    __resetAtLedgerCache();
    const seen: number[] = [];
    bad = (m, r) => { if (m === 'ledger') seen.push(r.ledger_index); return r; };
    const v = await getXrpUsdAtLedger(800, fake);
    expect(v?.ledgerIndex).toBe(800);
    expect(v?.price).toBeCloseTo(1.4, 3);
    expect(seen.sort((a, b) => b - a)).toEqual([800, 797, 794, 791, 788]);
    seen.length = 0;
    await getXrpUsdAtLedger(800, fake);
    expect(seen).toEqual([]); // cached
  });
  it('getXrpUsdAtLedger: checks fail at the tx ledger -> neighbouring anchor; all fail or testnet -> null', async () => {
    const { getXrpUsdAtLedger, __resetAtLedgerCache, PRICE_AT_LEDGER_ANCHORS } = await import('../xrp-price');
    expect(PRICE_AT_LEDGER_ANCHORS).toEqual([0, -4, 4, -8, 8]);
    __resetAtLedgerCache();
    // a wide spread at ledger 800 only (that reading belongs to the anchor-0 and anchor+4 windows)
    bad = (m, r) => (m === 'book_offers' && r.ledger_index === 800 && r.offers?.[0]?.TakerPays?.currency ? { ...r, offers: [{ TakerGets: rl(10_000), TakerPays: drops(8_000) }] } : r);
    expect((await getXrpUsdAtLedger(800, fake))?.ledgerIndex).toBe(796);
    __resetAtLedgerCache();
    bad = (m, r) => (m === 'amm_info' ? { ...r, amm: null } : r);
    expect(await getXrpUsdAtLedger(800, fake)).toBeNull();
    __resetAtLedgerCache();
    bad = null;
    net.n = 'testnet';
    expect(await getXrpUsdAtLedger(800, fake)).toBeNull();
  });
  it('verdict carries the minimum depth across readings', async () => {
    const { getXrpUsdAtLedger } = await import('../xrp-price');
    const v = await getXrpUsdAtLedger(800, fake);
    expect(v!.minDepthUsd).toBeGreaterThan(10_000);
  });
  it('F1: failover xrplcluster -> s1 -> s2', async () => {
    const { getXrpUsdAtLedger, MAINNET_FAILOVER } = await import('../xrp-price');
    expect(MAINNET_FAILOVER).toEqual(['https://s1.ripple.com', 'https://s2.ripple.com']);
    down = ['https://rpc.example', 'https://s1.ripple.com'];
    expect((await getXrpUsdAtLedger(800, fake))?.ledgerIndex).toBe(800);
    expect(urls.filter((u) => u === 'https://s2.ripple.com').length).toBeGreaterThan(0);
  });
  it('F1: a failed ledger is not re-read for 5 minutes', async () => {
    const { getXrpUsdAtLedger } = await import('../xrp-price');
    down = ['https://rpc.example', 'https://s1.ripple.com', 'https://s2.ripple.com'];
    expect(await getXrpUsdAtLedger(800, fake, 0)).toBeNull();
    down = [];
    urls.length = 0;
    expect(await getXrpUsdAtLedger(800, fake, 299_999)).toBeNull();
    expect(urls).toEqual([]);
    expect((await getXrpUsdAtLedger(800, fake, 300_000))?.ledgerIndex).toBe(800);
  });
  it('a read without validated:true is accepted only if bound to the validated ledger hash', async () => {
    const { getXrpUsdAtLedger, __resetAtLedgerCache } = await import('../xrp-price');
    const HASH = 'AB'.repeat(32);
    const withHash = (m: string, r: any) => (m === 'ledger' ? { ...r, ledger_hash: HASH } : m === 'book_offers' ? { ...r, validated: undefined, ledger_hash: HASH } : r);
    bad = withHash;
    expect((await getXrpUsdAtLedger(800, fake))?.ledgerIndex).toBe(800);
    __resetAtLedgerCache();
    bad = (m, r) => (m === 'ledger' ? { ...r, ledger_hash: HASH } : m === 'book_offers' ? { ...r, validated: undefined, ledger_hash: 'CD'.repeat(32) } : r);
    expect(await getXrpUsdAtLedger(800, fake)).toBeNull();
    __resetAtLedgerCache();
    bad = (m, r) => (m === 'book_offers' ? { ...r, validated: undefined } : r);
    expect(await getXrpUsdAtLedger(800, fake)).toBeNull();
  });
});
