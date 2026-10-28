import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER } from './stablecoins';

const CLASSIC = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

/**
 * Payment-request URI for the printed invoice QR: exactly `total` RLUSD (official issuer) to the
 * invoice's receiver with its destination tag. Xaman's documented request format
 * (https://docs.xaman.dev/simple-link-qr/payment-request-link) carries currency + issuer + dt +
 * amount, and falls back to a web page showing the request when Xaman isn't installed. This is
 * exactly what the RLUSD tag path matches. No pay token is ever included.
 * null if the address, tag or amount is unusable (then no QR is printed).
 */
export function buildRlusdPayUri(receiver: unknown, tag: unknown, total: unknown): string | null {
  const r = String(receiver ?? '').trim();
  const t = Number(tag);
  const amt = Number(total);
  if (!CLASSIC.test(r) || !Number.isInteger(t) || t < 1 || t > 4294967295) return null;
  if (!Number.isFinite(amt) || amt <= 0) return null;
  const q = new URLSearchParams({ amount: amt.toFixed(2), network: 'XRPL', dt: String(t), issuer: RLUSD_ISSUER, currency: RLUSD_CURRENCY_HEX });
  return `https://xaman.app/detect/request:${r}?${q.toString()}`;
}
