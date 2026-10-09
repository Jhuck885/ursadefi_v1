/** Platform business rules — single source of truth */

/** Minimum invoice amount (USD), checked against the service SUBTOTAL (before platform fee) */
export const MIN_INVOICE_AMOUNT_USD = 25;
/** @deprecated alias of MIN_INVOICE_AMOUNT_USD */
export const MIN_INVOICE_USD = MIN_INVOICE_AMOUNT_USD;

/** Minimum USD amount to mint an invoice as XRPL NFT */
export const MIN_MINT_USD = 50;

/** Platform fee rate (1%) */
export const PLATFORM_FEE_RATE = 0.01;

/**
 * Official XRPL address that receives the platform fee.
 * MUST be set via env in production:
 *   PLATFORM_FEE_RECEIVER or NEXT_PUBLIC_PLATFORM_FEE_RECEIVER
 * Never commit a personal wallet as a silent fallback.
 */
export const PLATFORM_FEE_RECEIVER =
  (typeof process !== 'undefined' && process.env.PLATFORM_FEE_RECEIVER) ||
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_PLATFORM_FEE_RECEIVER) ||
  '';

/**
 * Calculate platform fee from service subtotal.
 * Fee = subtotal × 1%, rounded to cents. No minimum fee; subtotal <= 0 (or NaN) → 0.
 */
export function calcPlatformFee(subtotalUsd: number): number {
  const raw = Number(subtotalUsd) || 0;
  if (raw <= 0) return 0;
  const pct = raw * PLATFORM_FEE_RATE;
  return parseFloat(pct.toFixed(2));
}

/** Fee rate displayed as percent string for invoices */
export const PLATFORM_FEE_PERCENT_LABEL = '1%';

/**
 * Validate an invoice's service subtotal (USD, before platform fee).
 * Returns an error message, or null when the amount is acceptable.
 */
export function validateInvoiceAmount(subtotalUsd: unknown): string | null {
  const n = typeof subtotalUsd === 'number' ? subtotalUsd : Number(subtotalUsd);
  if (!Number.isFinite(n) || n <= 0) return 'Invoice amount must be a positive number';
  if (n < MIN_INVOICE_AMOUNT_USD) return `Minimum invoice amount is $${MIN_INVOICE_AMOUNT_USD} (service subtotal)`;
  return null;
}
