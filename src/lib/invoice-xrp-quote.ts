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
