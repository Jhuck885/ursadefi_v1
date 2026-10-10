import { describe, it, expect, vi } from 'vitest';
const q = vi.hoisted(() => ({ v: null as any }));
vi.mock('@/lib/coin-prices', () => ({ getCoinQuotes: async () => q.v }));
import { GET } from './route';

describe('/api/quotes/crypto cache headers', () => {
  it('fresh: SWR', async () => {
    q.v = { xrp: { usd: 1 }, btc: null, asOf: 1, stale: false };
    const r = await GET();
    expect(r.headers.get('cache-control')).toBe('public, max-age=30, s-maxage=30, stale-while-revalidate=60');
  });
  it('stale: short cache', async () => {
    q.v = { xrp: { usd: 1 }, btc: null, asOf: 1, stale: true };
    expect((await GET()).headers.get('cache-control')).toBe('public, max-age=5, s-maxage=5');
  });
  it('none: 503 no-store', async () => {
    q.v = null;
    const r = await GET();
    expect(r.status).toBe(503);
    expect(r.headers.get('cache-control')).toBe('no-store');
  });
});
