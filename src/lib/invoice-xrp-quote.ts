/**
 * XRP invoice quote lock. When a payer chooses XRP, pay-invoice converts the stored USD total at
 * the live price into exact drops (rounded up), writes this quote into the Xaman payload's
 * custom_meta.blob (server-side, with our API secret), and verify-payment checks the ledger
 * payment against it. The client never sets the amount.
 */
export const XRP_QUOTE_WINDOW_MIN = 5; // VERT, 2026-10-10
/** Proposal (flag for VERT): payments validated up to 2 min after expiry still count (ledger close lag). */
export const XRP_QUOTE_GRACE_MS = 2 * 60_000;
export const XRP_RATE_SOURCE = 'xrpl-amm-book';

export interface InvoiceXrpQuote {
  kind: 'invoice-xrp';
  invoiceId: string;
  totalCents: number;
  drops: number;
  rate: number;
  source: string;
  createdAt: number;
  expiresAt: number;
}

/** Exact drops for a USD total in cents at `xrpUsd`, rounded UP so the creator is never short. */
export function invoiceDrops(totalCents: number, xrpUsd: number | null): number | null {
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) return null;
  if (!xrpUsd || !Number.isFinite(xrpUsd) || xrpUsd <= 0) return null;
  const d = Math.ceil(((totalCents / 100) / xrpUsd) * 1e6);
  return Number.isSafeInteger(d) && d > 0 ? d : null;
}

export function makeXrpQuote(invoiceId: string, totalCents: number, xrpUsd: number | null, now = Date.now()): InvoiceXrpQuote | null {
  const drops = invoiceDrops(totalCents, xrpUsd);
  if (drops === null) return null;
  return { kind: 'invoice-xrp', invoiceId, totalCents, drops, rate: xrpUsd as number, source: XRP_RATE_SOURCE, createdAt: now, expiresAt: now + XRP_QUOTE_WINDOW_MIN * 60_000 };
}

/** Parse the quote from a Xaman blob; null if missing, malformed, or for another invoice. */
export function decodeXrpQuote(blob: unknown, invoiceId: string): InvoiceXrpQuote | null {
  let q: any = blob;
  if (typeof blob === 'string') {
    try {
      q = JSON.parse(blob);
    } catch {
      return null;
    }
  }
  if (!q || typeof q !== 'object' || Array.isArray(q) || q.kind !== 'invoice-xrp' || String(q.invoiceId) !== invoiceId) return null;
  const ints = [q.totalCents, q.drops, q.createdAt, q.expiresAt];
  if (!ints.every((n) => Number.isSafeInteger(n) && n > 0)) return null;
  if (!(typeof q.rate === 'number' && Number.isFinite(q.rate) && q.rate > 0) || q.expiresAt <= q.createdAt) return null;
  return { kind: 'invoice-xrp', invoiceId, totalCents: q.totalCents, drops: q.drops, rate: q.rate, source: String(q.source || ''), createdAt: q.createdAt, expiresAt: q.expiresAt };
}

/**
 * Was the payment validated in time? Uses the ledger close time. Unknown time -> late (fail closed).
 * Late payments are NOT auto-marked paid (proposal, flag for VERT): the owner sees the payment and
 * can use Mark as paid.
 */
export function isLateForQuote(q: InvoiceXrpQuote, validatedAtMs: number | null): boolean {
  if (validatedAtMs === null) return true;
  return validatedAtMs > q.expiresAt + XRP_QUOTE_GRACE_MS;
}

export const XRP_PRICE_WARNING = (min = XRP_QUOTE_WINDOW_MIN) =>
  `XRP's price moves; this amount is locked for ${min} minutes. For a stable amount, pay in RLUSD (recommended).`;

/**
 * Live XRP quote refusal (pay path). Named constants live here so spread / depth / slippage
 * policy is one place. Conservative defaults: tighter than the global PRICE_LIMITS spread,
 * invoice-relative depth, and a hard fill-slippage cap. Fail closed on any RPC / parse error.
 */
/** Max (ask − bid) / mid in basis points. 50 bps = 0.5%. */
export const XRP_QUOTE_MAX_SPREAD_BPS = 50;
/** Max average-fill slippage vs mid to cover the invoice size, in basis points. 75 bps = 0.75%. */
export const XRP_QUOTE_MAX_SLIPPAGE_BPS = 75;
/** Near-mid depth on each side must be at least this multiple of the invoice USD. */
export const XRP_QUOTE_MIN_DEPTH_MULTIPLE = 5;

export const XRP_UNAVAILABLE_MESSAGE =
  "XRP isn't available for this invoice right now. Pay in RLUSD.";

export type XrpQuoteRefusal =
  | 'no_liquidity'
  | 'insufficient_depth'
  | 'spread_too_wide'
  | 'slippage_too_wide'
  | 'rpc_error';

/** Market snapshot used to decide whether we will lock an XRP quote for this invoice. */
export type XrpQuoteMarket = {
  hasAmm: boolean;
  hasBook: boolean;
  /** RLUSD per XRP mid. */
  mid: number;
  spreadBps: number;
  /** Thinner-side USD depth near mid (book + AMM). */
  depthUsd: number;
  /** Slippage (bps) to buy enough XRP to cover invoiceUsd; Infinity if the book/pool cannot fill. */
  fillSlippageBps: number;
};

export type XrpQuoteAssessment = { ok: true } | { ok: false; reason: XrpQuoteRefusal };

/**
 * Refuse to price XRP for this invoice when (a) no AMM or book liquidity, (b) depth at the
 * invoice size is too small, or (c) spread / slippage is too wide. `market === null` or
 * `rpcError` → fail closed.
 */
export function assessXrpQuote(
  invoiceUsd: number,
  market: XrpQuoteMarket | null,
  rpcError = false,
): XrpQuoteAssessment {
  if (rpcError || market === null) return { ok: false, reason: 'rpc_error' };
  if (!(invoiceUsd > 0) || !Number.isFinite(invoiceUsd)) return { ok: false, reason: 'rpc_error' };
  // (a) need both an AMM pool and an order book
  if (!market.hasAmm || !market.hasBook) return { ok: false, reason: 'no_liquidity' };
  if (!(market.mid > 0) || !Number.isFinite(market.mid)) return { ok: false, reason: 'no_liquidity' };
  if (!Number.isFinite(market.spreadBps) || !Number.isFinite(market.depthUsd)) {
    return { ok: false, reason: 'no_liquidity' };
  }
  // (c) spread
  if (market.spreadBps > XRP_QUOTE_MAX_SPREAD_BPS) return { ok: false, reason: 'spread_too_wide' };
  // (b) depth must cover N × invoice (filling the invoice must not exhaust the book/pool)
  if (market.depthUsd < invoiceUsd * XRP_QUOTE_MIN_DEPTH_MULTIPLE) {
    return { ok: false, reason: 'insufficient_depth' };
  }
  // (c) slippage / cannot fill
  if (!Number.isFinite(market.fillSlippageBps) || market.fillSlippageBps > XRP_QUOTE_MAX_SLIPPAGE_BPS) {
    return { ok: false, reason: 'slippage_too_wide' };
  }
  return { ok: true };
}

/**
 * Walk ask levels (price ascending, `usd` = RLUSD notional) to cover `invoiceUsd`.
 * Returns VWAP slippage vs mid in bps, or Infinity if the book cannot fill (exhausts).
 */
export function fillSlippageBps(
  asks: { price: number; usd: number }[],
  mid: number,
  invoiceUsd: number,
): number {
  if (!(mid > 0) || !(invoiceUsd > 0) || !Number.isFinite(mid) || !Number.isFinite(invoiceUsd)) {
    return Number.POSITIVE_INFINITY;
  }
  let left = invoiceUsd;
  let notional = 0;
  let pxUsd = 0;
  for (const lvl of asks) {
    if (!(lvl.price > 0) || !(lvl.usd > 0)) continue;
    const take = Math.min(left, lvl.usd);
    notional += take;
    pxUsd += lvl.price * take;
    left -= take;
    if (left <= 1e-9) break;
  }
  if (left > 1e-6 || notional <= 0) return Number.POSITIVE_INFINITY;
  const vwap = pxUsd / notional;
  return ((vwap - mid) / mid) * 10_000;
}

/**
 * Constant-product AMM fill slippage for spending `invoiceUsd` RLUSD to buy XRP.
 * Effective price = invoiceUsd / xrpOut; slippage vs the pool spot (rlusd/xrp).
 * Infinity if the pool cannot cover. Replaces the old synthetic book level at
 * mid*(1+depthBand/2), which reported a flat ~100 bps for every size ≤ ammUp.
 */
export function ammFillSlippageBps(
  amm: { xrp: number; rlusd: number },
  invoiceUsd: number,
): number {
  if (!(invoiceUsd > 0) || !(amm.xrp > 0) || !(amm.rlusd > 0)) {
    return Number.POSITIVE_INFINITY;
  }
  const spot = amm.rlusd / amm.xrp;
  if (!(spot > 0) || !Number.isFinite(spot)) return Number.POSITIVE_INFINITY;
  const k = amm.xrp * amm.rlusd;
  const newR = amm.rlusd + invoiceUsd;
  const xrpOut = amm.xrp - k / newR;
  if (!(xrpOut > 0) || !Number.isFinite(xrpOut)) return Number.POSITIVE_INFINITY;
  const eff = invoiceUsd / xrpOut;
  return ((eff - spot) / spot) * 10_000;
}

/**
 * Build a quote-market snapshot from AMM + book levels (pure; unit-tested).
 * `depthBand` is the fraction around mid used for near-mid depth (same idea as PRICE_LIMITS.DEPTH_BAND).
 */
export function marketFromLiquidity(
  amm: { xrp: number; rlusd: number } | null,
  asks: { price: number; usd: number }[],
  bids: { price: number; usd: number }[],
  invoiceUsd: number,
  depthBand = 0.02,
): XrpQuoteMarket {
  const hasAmm = !!(amm && amm.xrp > 0 && amm.rlusd > 0);
  const ask0 = asks[0]?.price;
  const bid0 = bids[0]?.price;
  const hasBook = !!(ask0 && bid0 && ask0 > 0 && bid0 > 0);
  if (!hasBook) {
    return {
      hasAmm,
      hasBook: false,
      mid: 0,
      spreadBps: Number.POSITIVE_INFINITY,
      depthUsd: 0,
      fillSlippageBps: Number.POSITIVE_INFINITY,
    };
  }
  const mid = (ask0! + bid0!) / 2;
  const spreadBps = ((ask0! - bid0!) / mid) * 10_000;
  // Near-mid book depth + constant-product AMM band depth (same formula as ammDepthUsd).
  let ammUp = 0;
  let ammDown = 0;
  if (hasAmm && amm) {
    ammUp = amm.rlusd * (Math.sqrt(1 + depthBand) - 1);
    ammDown = amm.rlusd * (1 - Math.sqrt(1 - depthBand));
  }
  const askDepth =
    ammUp + asks.filter((l) => l.price <= mid * (1 + depthBand)).reduce((s, l) => s + l.usd, 0);
  const bidDepth =
    ammDown + bids.filter((l) => l.price >= mid * (1 - depthBand)).reduce((s, l) => s + l.usd, 0);
  const depthUsd = Math.min(askDepth, bidDepth);
  // Fill slippage: constant-product AMM impact when a pool is present; otherwise walk asks.
  // Do not model the AMM as a single level at mid*(1+band/2) — that floor is exactly 100 bps
  // when band=0.02 and always fails the 75 bps cap for any invoice ≤ ammUp.
  const fillSlip =
    hasAmm && amm ? ammFillSlippageBps(amm, invoiceUsd) : fillSlippageBps(asks, mid, invoiceUsd);
  return {
    hasAmm,
    hasBook: true,
    mid,
    spreadBps,
    depthUsd,
    fillSlippageBps: fillSlip,
  };
}
