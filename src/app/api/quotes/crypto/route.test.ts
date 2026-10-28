import { describe, it, expect, vi } from 'vitest';
const q = vi.hoisted(() => ({ v: null as any }));
vi.mock('@/lib/xrp-price', () => ({ getXrpPriceVerdict: async () => q.v, XRP_PRICE_SOURCE: 'xrpl-amm-book' }));
import { GET } from './route';

describe('/api/quotes/crypto (XRPL on-ledger price)', () => {
  it('ok: XRP only, ledger source, SWR cache', async () => {
    q.v = { ok: true, price: 1.4, readings: 5, spanMs: 40000, ledgerIndex: 1 };
    const r = await GET();
    expect(r.headers.get('cache-control')).toBe('public, max-age=30, s-maxage=30, stale-while-revalidate=60');
    const j = await r.json();
    expect(j).toMatchObject({ xrp: { usd: 1.4 }, source: 'xrpl-amm-book', label: 'XRPL on-ledger price' });
    expect(j.btc).toBeUndefined();
  });
  it('refused: 503 no-store', async () => {
    q.v = { ok: false, reason: 'spread too wide' };
    const r = await GET();
    expect(r.status).toBe(503);
    expect(r.headers.get('cache-control')).toBe('no-store');
  });
});
