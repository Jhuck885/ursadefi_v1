/**
 * Integer-cent money helpers (isomorphic). All server-side money checks compare integer cents,
 * never floats. DB columns stay numeric USD; values are converted to cents at the boundary.
 */

/** Platform fee in basis points (= PLATFORM_FEE_RATE × 10000). Keep in sync with PLATFORM_FEE_RATE. */
export const PLATFORM_FEE_BPS = 50;

/**
 * USD (number or decimal string) -> integer cents. Returns null for non-finite, negative,
 * sub-cent (more than 2 decimals) or absurdly large values.
 */
export function toCents(v: unknown): number | null {
  if (typeof v === 'string') {
    const s = v.trim();
    if (!/^\d{1,13}(\.\d{1,2})?$/.test(s)) {
      // Allow trailing zeros beyond 2 decimals ("50.500"), nothing else.
      const m = /^(\d{1,13})\.(\d{1,2})0+$/.exec(s);
      if (!m) return null;
      return Number(m[1]) * 100 + Number(m[2].padEnd(2, '0'));
    }
    const [i, f = ''] = s.split('.');
    return Number(i) * 100 + Number(f.padEnd(2, '0'));
  }
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1e13) return null;
  const c = Math.round(v * 100);
  if (Math.abs(v * 100 - c) > 1e-6) return null; // sub-cent
  return c;
}

/** Integer cents -> USD number (for display / XRPL amount strings only). */
export const centsToUsd = (c: number) => c / 100;

/** Platform fee on integer cents (PLATFORM_FEE_BPS), rounded half-up to the cent, using integer math only. */
export function feeCents(subtotalCents: number): number {
  if (!Number.isInteger(subtotalCents) || subtotalCents <= 0) return 0;
  return Math.floor((subtotalCents * PLATFORM_FEE_BPS + 5000) / 10000);
}

/** qty x unit price in cents, rounded to the cent. qty may be fractional (e.g. 1.5 hours). */
export function lineCents(qty: number, priceCents: number): number {
  return Math.round(qty * priceCents);
}
