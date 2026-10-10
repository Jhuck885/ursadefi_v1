import 'server-only';

/**
 * Display-only XRP/BTC quotes for the dashboard widgets, fetched server-side from CoinGecko
 * (one upstream call per TTL for all users, instead of three per browser tab per minute).
 * Same pattern as xrp-price.ts. NOT used for payment checks: those stay on getXrpUsd(),
 * which never serves stale data. Here a last-good value may be served for up to STALE_MS.
 */
export type CoinQuote = { usd: number; change24h: number | null; eur: number | null; jpy: number | null };
export type CoinQuotes = { xrp: CoinQuote | null; btc: CoinQuote | null; asOf: number; stale: boolean };

const URL =
  'https://api.coingecko.com/api/v3/simple/price?ids=ripple,bitcoin&vs_currencies=usd,eur,jpy&include_24hr_change=true';
export const TTL_MS = 60_000;
export const STALE_MS = 10 * 60_000;
/** After an upstream failure, don't call CoinGecko again for this long (SuperGrok #22 note). */
export const BACKOFF_MS = 15_000;
let failedAt: number | null = null;

let cache: { q: Omit<CoinQuotes, 'stale'>; at: number } | null = null;

const num = (v: unknown) => {
  const n = Number(v);
  return typeof v === 'number' && Number.isFinite(n) ? n : null;
};

function parseCoin(c: any): CoinQuote | null {
  const usd = num(c?.usd);
  if (usd == null || usd <= 0) return null;
  return { usd, change24h: num(c?.usd_24h_change), eur: num(c?.eur), jpy: num(c?.jpy) };
}

export async function getCoinQuotes(fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<CoinQuotes | null> {
  if (cache && now - cache.at < TTL_MS) return { ...cache.q, stale: false };
  if (failedAt != null && now - failedAt < BACKOFF_MS) return lastGood(now);
  try {
    const res = await fetchImpl(URL, { signal: AbortSignal.timeout(4000), cache: 'no-store', headers: { Accept: 'application/json' } });
    if (res.ok) {
      const j = (await res.json()) as Record<string, unknown>;
      const xrp = parseCoin(j?.ripple);
      const btc = parseCoin(j?.bitcoin);
      if (xrp || btc) {
        cache = { q: { xrp, btc, asOf: now }, at: now };
        failedAt = null;
        return { ...cache.q, stale: false };
      }
    }
  } catch {
    /* fall through to last-good */
  }
  failedAt = now;
  return lastGood(now);
}

function lastGood(now: number): CoinQuotes | null {
  return cache && now - cache.at < STALE_MS ? { ...cache.q, stale: true } : null;
}

/** Test hook. */
export function __resetCoinQuotesCache() {
  cache = null;
  failedAt = null;
}
