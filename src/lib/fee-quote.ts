/**
 * Platform fee asset and quote, shared by pay-fee (creates the Xaman payload) and resolve-fee
 * (verifies the ledger payment). The fee may be paid in RLUSD or XRP only.
 */
export type FeeAsset = 'RLUSD' | 'XRP';
export const FEE_ASSETS: readonly FeeAsset[] = ['RLUSD', 'XRP'];

/** Whitelist: only RLUSD or XRP; anything else (USDC, junk, missing) means RLUSD. */
export function feeAssetFrom(v: unknown): FeeAsset {
  const s = typeof v === 'string' ? v.trim().toUpperCase() : '';
  return s === 'XRP' ? 'XRP' : 'RLUSD';
}

/** Server-side XRP quote in drops, rounded up so the fee is never short. null without a price. */
export function feeDrops(feeCents: number, xrpUsd: number | null): number | null {
  if (!Number.isInteger(feeCents) || feeCents <= 0) return null;
  if (!xrpUsd || !Number.isFinite(xrpUsd) || xrpUsd <= 0) return null;
  const drops = Math.ceil(((feeCents / 100) / xrpUsd) * 1e6);
  return Number.isSafeInteger(drops) && drops > 0 ? drops : null;
}

/** Quote stored in the Xaman payload's custom_meta.blob (set by our server with the API secret). */
export interface FeeQuoteBlob {
  kind: 'platform-fee';
  invoiceId: string;
  asset: FeeAsset;
  feeCents: number;
  drops?: number;
  /** ms epoch when the server made this quote. */
  quotedAt: number;
}

/** XRP quotes older than this are refused at resolve time; the Xaman payload itself expires after 10 min. */
export const XRP_QUOTE_MAX_AGE_MS = 15 * 60_000;
export const FEE_PAYLOAD_EXPIRE_MIN = 10;

/** true if an XRP quote is too old to settle against (RLUSD quotes don't depend on a price). */
export function isStaleXrpQuote(q: FeeQuoteBlob, now = Date.now()): boolean {
  return q.asset === 'XRP' && !(now - q.quotedAt <= XRP_QUOTE_MAX_AGE_MS);
}

export function encodeFeeQuote(q: FeeQuoteBlob): Record<string, unknown> {
  return { ...q };
}

/** Parse and validate the quote for this invoice. null if missing, malformed or for another invoice. */
export function decodeFeeQuote(blob: unknown, invoiceId: string): FeeQuoteBlob | null {
  let q: any = blob;
  if (typeof blob === 'string') {
    try {
      q = JSON.parse(blob);
    } catch {
      return null;
    }
  }
  if (!q || typeof q !== 'object' || Array.isArray(q)) return null;
  if (!q || q.kind !== 'platform-fee' || String(q.invoiceId) !== invoiceId) return null;
  if (q.asset !== 'RLUSD' && q.asset !== 'XRP') return null;
  if (!Number.isInteger(q.feeCents) || q.feeCents <= 0) return null;
  if (q.asset === 'XRP' && !(Number.isSafeInteger(q.drops) && q.drops > 0)) return null;
  if (!Number.isSafeInteger(q.quotedAt) || q.quotedAt <= 0) return null;
  return { kind: 'platform-fee', invoiceId: String(q.invoiceId), asset: q.asset, feeCents: q.feeCents, quotedAt: q.quotedAt, ...(q.asset === 'XRP' ? { drops: q.drops } : {}) };
}
