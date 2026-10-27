/**
 * XRP/USD from the XRP Ledger itself: the XRP/RLUSD AMM pool and the XRP/RLUSD order book, read at
 * VALIDATED ledgers only, with RLUSD's mainnet issuer. RLUSD is treated as 1 USD.
 * Pure functions + thresholds (unit-tested); the fetching lives in xrp-price.ts.
 */
export const PRICE_LIMITS = {
  /** Readings per price: validated ledgers L, L-STEP, ... (5 readings, 12 ledgers apart in total). */
  READINGS: 5,
  LEDGER_STEP: 3,
  /** The readings must span roughly 30–60 s of ledger close time (accepting 20–90 s). */
  MIN_SPAN_MS: 20_000,
  MAX_SPAN_MS: 90_000,
  /** |AMM price − book mid| / book mid, per reading. */
  MAX_AMM_BOOK_DIVERGENCE: 0.02,
  /** (best ask − best bid) / book mid, per reading. */
  MAX_SPREAD: 0.01,
  /** Depth band around the mid, and the minimum USD (RLUSD) depth on EACH side, book + AMM. */
  DEPTH_BAND: 0.02,
  MIN_DEPTH_USD: 10_000,
  /** Newest reading vs the window median. */
  MAX_MOVE_IN_WINDOW: 0.015,
  /** Window median vs the last accepted price on this server instance (if it is recent). */
  MAX_MOVE_VS_BASELINE: 0.03,
  BASELINE_MAX_AGE_MS: 10 * 60_000,
  /** Accepted price is reused for this long (per instance). */
  CACHE_MS: 30_000,
  RPC_TIMEOUT_MS: 4_000,
  /**
   * Tag-path XRP auto-match: depth within ±DEPTH_BAND on EACH side must be at least this multiple of the
   * invoice USD at EVERY reading, so the payment is small next to the liquidity that set the price.
   */
  TAG_DEPTH_MULTIPLE: 10,
  /** A failed valuation at a ledger is not retried for this long (per instance). */
  AT_LEDGER_FAIL_CACHE_MS: 5 * 60_000,
  /** Wall-clock budget for one at-ledger valuation (anchors stop starting after this; route maxDuration is 30 s). */
  AT_LEDGER_BUDGET_MS: 12_000,
} as const;

export interface AmmPool { xrp: number; rlusd: number }
export interface BookLevel { price: number; usd: number }
export interface Reading {
  ledgerIndex: number;
  closeMs: number;
  amm: AmmPool;
  /** Asks: XRP offered for RLUSD (price RLUSD per XRP), ascending. Bids: RLUSD offered for XRP, descending. */
  asks: BookLevel[];
  bids: BookLevel[];
}
export type PriceVerdict =
  | { ok: true; price: number; readings: number; spanMs: number; ledgerIndex: number; minDepthUsd: number }
  | { ok: false; reason: string };

const isPos = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** XRP drops string or issued {value} -> number; anything else NaN. */
export function amountValue(a: unknown): number {
  if (typeof a === 'string') return /^[0-9]{1,17}$/.test(a) ? Number(a) / 1e6 : NaN;
  if (a && typeof a === 'object' && typeof (a as any).value === 'string') return Number((a as any).value);
  return NaN;
}

const isRlusd = (a: any, cur: string, iss: string) => a && typeof a === 'object' && String(a.currency).toUpperCase() === cur && a.issuer === iss;

/** amm_info result -> pool, only if it's XRP + mainnet RLUSD. */
export function parseAmm(result: any, rlusdHex: string, issuer: string): AmmPool | null {
  const a = result?.amm;
  if (!a) return null;
  let xrp = NaN, rlusd = NaN;
  if (typeof a.amount === 'string' && isRlusd(a.amount2, rlusdHex, issuer)) { xrp = amountValue(a.amount); rlusd = amountValue(a.amount2); }
  else if (typeof a.amount2 === 'string' && isRlusd(a.amount, rlusdHex, issuer)) { xrp = amountValue(a.amount2); rlusd = amountValue(a.amount); }
  return isPos(xrp) && isPos(rlusd) ? { xrp, rlusd } : null;
}

/**
 * book_offers -> levels. side 'ask': taker_gets XRP, taker_pays RLUSD (price = pays/gets, usd = pays).
 * side 'bid': taker_gets RLUSD, taker_pays XRP (price = gets/pays, usd = gets). Funded amounts preferred;
 * offers in the wrong currency/issuer are ignored.
 */
export function parseBook(offers: any[], side: 'ask' | 'bid', rlusdHex: string, issuer: string): BookLevel[] {
  const out: BookLevel[] = [];
  for (const o of Array.isArray(offers) ? offers : []) {
    const gets = o?.taker_gets_funded ?? o?.TakerGets;
    const pays = o?.taker_pays_funded ?? o?.TakerPays;
    const xrpSide = side === 'ask' ? gets : pays;
    const usdSide = side === 'ask' ? pays : gets;
    if (typeof xrpSide !== 'string' || !isRlusd(usdSide, rlusdHex, issuer)) continue;
    const x = amountValue(xrpSide), u = amountValue(usdSide);
    if (!isPos(x) || !isPos(u)) continue;
    out.push({ price: u / x, usd: u });
  }
  return out.sort((a, b) => (side === 'ask' ? a.price - b.price : b.price - a.price));
}

/** Tag-path XRP: is the market deep enough (at every reading) to auto-value a payment of `usd`? */
export const depthCovers = (minDepthUsd: number, usd: number, L = PRICE_LIMITS) =>
  Number.isFinite(minDepthUsd) && usd > 0 && minDepthUsd >= L.TAG_DEPTH_MULTIPLE * usd;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Constant-product AMM: RLUSD needed to move its price by `band` up (buy side) / down (sell side). */
export function ammDepthUsd(p: AmmPool, band: number): { up: number; down: number } {
  return { up: p.rlusd * (Math.sqrt(1 + band) - 1), down: p.rlusd * (1 - Math.sqrt(1 - band)) };
}

/** One reading's checks. Returns its price (mean of AMM price and book mid) or a reason. */
export function checkReading(r: Reading, L = PRICE_LIMITS): { ok: true; price: number; depthUsd: number } | { ok: false; reason: string } {
  if (!isPos(r.amm?.xrp) || !isPos(r.amm?.rlusd)) return { ok: false, reason: 'no AMM pool' };
  const ask = r.asks[0]?.price, bid = r.bids[0]?.price;
  if (!isPos(ask) || !isPos(bid)) return { ok: false, reason: 'empty order book' };
  if (bid > ask) return { ok: false, reason: 'crossed book' };
  const mid = (ask + bid) / 2;
  if ((ask - bid) / mid > L.MAX_SPREAD) return { ok: false, reason: 'spread too wide' };
  const amm = r.amm.rlusd / r.amm.xrp;
  if (Math.abs(amm - mid) / mid > L.MAX_AMM_BOOK_DIVERGENCE) return { ok: false, reason: 'AMM and order book disagree' };
  const d = ammDepthUsd(r.amm, L.DEPTH_BAND);
  const askDepth = d.up + r.asks.filter((l) => l.price <= mid * (1 + L.DEPTH_BAND)).reduce((s, l) => s + l.usd, 0);
  const bidDepth = d.down + r.bids.filter((l) => l.price >= mid * (1 - L.DEPTH_BAND)).reduce((s, l) => s + l.usd, 0);
  if (Math.min(askDepth, bidDepth) < L.MIN_DEPTH_USD) return { ok: false, reason: 'not enough depth near the mid' };
  return { ok: true, price: (amm + mid) / 2, depthUsd: Math.min(askDepth, bidDepth) };
}

/**
 * All readings must pass; the price is their median. Refused if the window is too short/long,
 * the newest reading moved too far from the median, or the median moved too far from a recent
 * baseline. readings[0] is the newest.
 */
export function evaluateReadings(readings: Reading[], baseline: { price: number; at: number } | null, now: number, L = PRICE_LIMITS): PriceVerdict {
  if (readings.length < L.READINGS) return { ok: false, reason: 'not enough readings' };
  const prices: number[] = [];
  let minDepthUsd = Infinity;
  for (const r of readings) {
    const c = checkReading(r, L);
    if (!c.ok) return c;
    prices.push(c.price);
    minDepthUsd = Math.min(minDepthUsd, c.depthUsd);
  }
  const span = readings[0].closeMs - readings[readings.length - 1].closeMs;
  if (!(span >= L.MIN_SPAN_MS && span <= L.MAX_SPAN_MS)) return { ok: false, reason: 'reading window out of range' };
  const med = median(prices);
  if (Math.abs(prices[0] - med) / med > L.MAX_MOVE_IN_WINDOW) return { ok: false, reason: 'price moving too fast' };
  if (baseline && now - baseline.at <= L.BASELINE_MAX_AGE_MS && Math.abs(med - baseline.price) / baseline.price > L.MAX_MOVE_VS_BASELINE) {
    return { ok: false, reason: 'price moved too far from the recent baseline' };
  }
  return { ok: true, price: med, readings: readings.length, spanMs: span, ledgerIndex: readings[0].ledgerIndex, minDepthUsd };
}
