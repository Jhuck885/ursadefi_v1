import 'server-only';
import { serverXrplNetwork } from './xrpl-network';
import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER } from './stablecoins';
import { PRICE_LIMITS, evaluateReadings, parseAmm, parseBook, type PriceVerdict, type Reading } from './xrpl-price-core';

/**
 * XRP/USD from the XRP Ledger (XRP/RLUSD AMM + order book), validated ledgers only, mainnet only.
 * Each price takes PRICE_LIMITS.READINGS readings at validated ledgers L, L-3, L-6, ... (about
 * 40–50 s of ledger history, read in parallel), so it needs no background sampler and no storage
 * and fits a single serverless request. Any error or failed safeguard -> null (callers refuse XRP).
 * The accepted price is cached for 30 s per instance and kept as the baseline for the move check.
 */
export const XRP_PRICE_SOURCE = 'xrpl-amm-book';

let cache: { price: number; at: number } | null = null;
let baseline: { price: number; at: number } | null = null;
let last: PriceVerdict | null = null;


type Rpc = (method: string, params: Record<string, unknown>) => Promise<any>;

function makeRpc(fetchImpl: typeof fetch): Rpc {
  const url = serverXrplNetwork().rpcUrl;
  return async (method, params) => {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method, params: [{ ...params, api_version: 1 }] }),
      signal: AbortSignal.timeout(PRICE_LIMITS.RPC_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`rpc ${method} ${res.status}`);
    const j = (await res.json()) as { result?: any };
    const r = j?.result;
    if (!r || r.error || r.status === 'error') throw new Error(`rpc ${method} error`);
    return r;
  };
}

const RLUSD = { currency: RLUSD_CURRENCY_HEX, issuer: RLUSD_ISSUER };
const XRP = { currency: 'XRP' };

/** One reading at a specific validated ledger; every response must be validated and for that ledger. */
async function readAt(rpc: Rpc, ledger: number): Promise<Reading> {
  const [lg, amm, asks, bids] = await Promise.all([
    rpc('ledger', { ledger_index: ledger }),
    rpc('amm_info', { asset: XRP, asset2: RLUSD, ledger_index: ledger }),
    rpc('book_offers', { taker_gets: XRP, taker_pays: RLUSD, ledger_index: ledger, limit: 100 }),
    rpc('book_offers', { taker_gets: RLUSD, taker_pays: XRP, ledger_index: ledger, limit: 100 }),
  ]);
  for (const r of [lg, amm, asks, bids]) {
    if (r.validated !== true || Number(r.ledger_index ?? r.ledger_current_index) !== ledger) throw new Error('not a validated reading');
  }
  const closeMs = Date.parse(String(lg.ledger?.close_time_iso ?? ''));
  if (!Number.isFinite(closeMs)) throw new Error('no close time');
  const pool = parseAmm(amm, RLUSD_CURRENCY_HEX, RLUSD_ISSUER);
  if (!pool) throw new Error('no AMM pool');
  return {
    ledgerIndex: ledger,
    closeMs,
    amm: pool,
    asks: parseBook(asks.offers, 'ask', RLUSD_CURRENCY_HEX, RLUSD_ISSUER),
    bids: parseBook(bids.offers, 'bid', RLUSD_CURRENCY_HEX, RLUSD_ISSUER),
  };
}

/** Full verdict (for logs/tests). Never throws. */
export async function getXrpPriceVerdict(fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<PriceVerdict> {
  if (cache && now - cache.at < PRICE_LIMITS.CACHE_MS) return { ok: true, price: cache.price, readings: 0, spanMs: 0, ledgerIndex: 0 };
  try {
    if (serverXrplNetwork().network !== 'mainnet') return (last = { ok: false, reason: 'RLUSD price is mainnet-only' });
    const rpc = makeRpc(fetchImpl);
    const v = await rpc('ledger', { ledger_index: 'validated' });
    const top = Number(v?.ledger_index ?? v?.ledger?.ledger_index);
    if (v?.validated !== true || !Number.isSafeInteger(top) || top <= 0) throw new Error('no validated ledger');
    const idx = Array.from({ length: PRICE_LIMITS.READINGS }, (_, i) => top - i * PRICE_LIMITS.LEDGER_STEP);
    const readings = await Promise.all(idx.map((l) => readAt(rpc, l)));
    const verdict = evaluateReadings(readings, baseline, now);
    if (verdict.ok) {
      cache = { price: verdict.price, at: now };
      baseline = { price: verdict.price, at: now };
    }
    return (last = verdict);
  } catch (e) {
    return (last = { ok: false, reason: (e as Error)?.message || 'price error' });
  }
}

/** XRP/USD for payment quotes, or null (fail closed). */
export async function getXrpUsd(fetchImpl: typeof fetch = fetch): Promise<number | null> {
  const v = await getXrpPriceVerdict(fetchImpl);
  if (!v.ok) console.warn('xrpl price refused:', v.reason);
  return v.ok ? v.price : null;
}

/** Test hook. */
export function __resetXrpPriceCache() {
  cache = null;
  baseline = null;
  last = null;
}
export const __lastVerdict = () => last;

/**
 * XRP/USD AT A PAST VALIDATED LEDGER (pricing an XRP payment at its own ledger). Same readings and
 * PRICE_LIMITS as the live price (L, L-3, ..., median, all safeguards) but no live baseline and no
 * live fallback. If the checks fail at the tx's ledger, nearby anchors are tried (PRICE_AT_LEDGER_ANCHORS,
 * all within ~30 s of the payment); a later ledger is only used if it is validated. Successes are cached
 * per ledger (deterministic history). Any error -> null: the payment is left unmatched, never priced live.
 */
export const PRICE_AT_LEDGER_ANCHORS = [0, -4, 4, -8, 8] as const;
const atLedgerCache = new Map<number, { price: number; ledgerIndex: number }>();

export async function getXrpUsdAtLedger(
  ledger: number,
  fetchImpl: typeof fetch = fetch,
): Promise<{ price: number; ledgerIndex: number } | null> {
  if (!Number.isSafeInteger(ledger) || ledger <= PRICE_LIMITS.READINGS * PRICE_LIMITS.LEDGER_STEP + 8) return null;
  const hit = atLedgerCache.get(ledger);
  if (hit) return hit;
  if (serverXrplNetwork().network !== 'mainnet') return null;
  const rpc = makeRpc(fetchImpl);
  for (const off of PRICE_AT_LEDGER_ANCHORS) {
    const top = ledger + off;
    try {
      const idx = Array.from({ length: PRICE_LIMITS.READINGS }, (_, i) => top - i * PRICE_LIMITS.LEDGER_STEP);
      const readings = await Promise.all(idx.map((l) => readAt(rpc, l)));
      // No baseline: the live baseline says nothing about a past ledger. Time arg is unused without one.
      const v = evaluateReadings(readings, null, 0);
      if (v.ok) {
        const out = { price: v.price, ledgerIndex: top };
        if (atLedgerCache.size > 500) atLedgerCache.clear();
        atLedgerCache.set(ledger, out);
        return out;
      }
      console.warn('xrpl price at ledger refused:', v.reason);
    } catch (e) {
      console.warn('xrpl price at ledger error:', (e as Error)?.message);
    }
  }
  return null;
}
export const __resetAtLedgerCache = () => atLedgerCache.clear();
