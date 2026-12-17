import 'server-only';

export const BTC_QUOTE_WINDOW_MIN = 15;
const CACHE_MS = 30_000;
const MAX_SPREAD = 0.02;

let cached: { price: number; at: number } | null = null;

async function fetchCoinbaseBtcUsd(fetchImpl: typeof fetch): Promise<number | null> {
  try {
    const res = await fetchImpl('https://api.coinbase.com/v2/prices/BTC-USD/spot', {
      signal: AbortSignal.timeout(4000),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { data?: { amount?: string } };
    const n = Number(j?.data?.amount);
    return Number.isFinite(n) && n > 1000 ? n : null;
  } catch {
    return null;
  }
}

async function fetchKrakenBtcUsd(fetchImpl: typeof fetch): Promise<number | null> {
  try {
    const res = await fetchImpl('https://api.kraken.com/0/public/Ticker?pair=XBTUSD', {
      signal: AbortSignal.timeout(4000),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { result?: { XXBTZUSD?: { c?: [string, string] } } };
    const n = Number(j?.result?.XXBTZUSD?.c?.[0]);
    return Number.isFinite(n) && n > 1000 ? n : null;
  } catch {
    return null;
  }
}

/**
 * Fetch BTC/USD spot price from Coinbase and Kraken in parallel.
 * Fails closed if both fail or if the two venues diverge by > 2%.
 */
export async function getBtcUsdSpot(fetchImpl: typeof fetch = fetch, nowMs: number = Date.now()): Promise<number | null> {
  if (cached && nowMs - cached.at < CACHE_MS) return cached.price;
  const [cb, kr] = await Promise.all([fetchCoinbaseBtcUsd(fetchImpl), fetchKrakenBtcUsd(fetchImpl)]);
  if (cb && kr) {
    const mid = (cb + kr) / 2;
    if (Math.abs(cb - kr) / mid > MAX_SPREAD) return null;
    const rounded = Math.round(mid * 100) / 100;
    cached = { price: rounded, at: nowMs };
    return rounded;
  }
  const single = cb ?? kr;
  if (!single) return null;
  const rounded = Math.round(single * 100) / 100;
  cached = { price: rounded, at: nowMs };
  return rounded;
}

/** Integer satoshis needed to cover `totalCents` USD at `btcUsd` (rounded up so invoice isn't short). */
export function satsForUsdCents(totalCents: number, btcUsd: number): number | null {
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0 || !Number.isFinite(btcUsd) || btcUsd <= 0) {
    return null;
  }
  const sats = Math.ceil((totalCents * 1_000_000) / btcUsd);
  return Number.isSafeInteger(sats) && sats > 0 ? sats : null;
}

export function resetBtcPriceCacheForTests(): void {
  cached = null;
}
