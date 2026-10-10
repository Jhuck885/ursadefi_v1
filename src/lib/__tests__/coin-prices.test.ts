import { describe, it, expect, beforeEach, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { getCoinQuotes, __resetCoinQuotesCache, TTL_MS, STALE_MS } from '../coin-prices';

const ok = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;
const bad = (status = 429) => vi.fn(async () => new Response('{}', { status })) as unknown as typeof fetch;
const GOOD = { ripple: { usd: 1.41, eur: 1.2, jpy: 210, usd_24h_change: 1.9 }, bitcoin: { usd: 82974, usd_24h_change: -0.06 } };

describe('coin-prices (server-side CoinGecko for XRP + BTC)', () => {
  beforeEach(() => __resetCoinQuotesCache());
  it('parses XRP and BTC', async () => {
    const q = await getCoinQuotes(ok(GOOD), 1000);
    expect(q?.xrp).toEqual({ usd: 1.41, change24h: 1.9, eur: 1.2, jpy: 210 });
    expect(q?.btc?.usd).toBe(82974);
    expect(q?.stale).toBe(false);
  });
  it('caches for TTL: one upstream call', async () => {
    const f = ok(GOOD);
    await getCoinQuotes(f, 1000);
    await getCoinQuotes(f, 1000 + TTL_MS - 1);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('429 upstream serves last-good (stale) within STALE_MS, then null', async () => {
    await getCoinQuotes(ok(GOOD), 1000);
    const s = await getCoinQuotes(bad(), 1000 + TTL_MS + 1);
    expect(s?.stale).toBe(true);
    expect(s?.btc?.usd).toBe(82974);
    expect(await getCoinQuotes(bad(), 1000 + STALE_MS + 1)).toBeNull();
  });
  it('rejects junk and non-numeric prices', async () => {
    expect(await getCoinQuotes(ok({ ripple: { usd: 'x' }, bitcoin: { usd: -1 } }), 1)).toBeNull();
    expect(await getCoinQuotes(vi.fn(async () => { throw new Error('net'); }) as unknown as typeof fetch, 2)).toBeNull();
  });
});

describe('coin-prices backoff (SuperGrok #22 note)', () => {
  beforeEach(() => __resetCoinQuotesCache());
  it('after a failure, no upstream call for 15s; serves last-good meanwhile', async () => {
    const { BACKOFF_MS } = await import('../coin-prices');
    expect(BACKOFF_MS).toBe(15_000);
    await getCoinQuotes(ok(GOOD), 0);
    const b = bad();
    expect((await getCoinQuotes(b, TTL_MS + 1))?.stale).toBe(true);
    const g = ok(GOOD);
    expect((await getCoinQuotes(g, TTL_MS + 1 + BACKOFF_MS - 1))?.stale).toBe(true);
    expect(g).toHaveBeenCalledTimes(0);
    expect((await getCoinQuotes(g, TTL_MS + 1 + BACKOFF_MS))?.stale).toBe(false);
    expect(g).toHaveBeenCalledTimes(1);
  });
  it('cold failure backs off too and returns null', async () => {
    const b = bad();
    expect(await getCoinQuotes(b, 0)).toBeNull();
    expect(await getCoinQuotes(b, 5000)).toBeNull();
    expect(b).toHaveBeenCalledTimes(1);
  });
});
