import 'server-only';

/**
 * Live XRP/USD price for server-side payment checks. No fixed fallback: returns null when
 * no fresh price is available, and callers must refuse XRP payments in that case.
 */
let cache: { usd: number; at: number } | null = null;
const TTL_MS = 60_000;

export async function getXrpUsd(fetchImpl: typeof fetch = fetch): Promise<number | null> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.usd;
  try {
    const res = await fetchImpl('https://api.coingecko.com/api/v3/simple/price?ids=ripple&vs_currencies=usd', {
      signal: AbortSignal.timeout(4000),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { ripple?: { usd?: unknown } };
    const usd = Number(j?.ripple?.usd);
    if (!Number.isFinite(usd) || usd <= 0) return null;
    cache = { usd, at: Date.now() };
    return usd;
  } catch {
    return null;
  }
}

/** Test hook. */
export function __resetXrpPriceCache() {
  cache = null;
}
