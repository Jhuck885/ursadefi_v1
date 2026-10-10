/** Public payer link helpers. The token only ever lives in the URL fragment (#t=...). */
export const PAY_BASE = 'https://www.ursadefi.com';
const TOKEN_RX = /^[A-Za-z0-9_-]{32,128}$/;

/** https://www.ursadefi.com/pay/<id>#t=<token>, or null if the token is missing/invalid. */
export function buildPayLink(invoiceId: string, token: string | null | undefined): string | null {
  if (!invoiceId || !token || !TOKEN_RX.test(token)) return null;
  return `${PAY_BASE}/pay/${encodeURIComponent(invoiceId)}#t=${token}`;
}

/** Parse t=<token> from a fragment string ("#t=..." or "t=..."). */
export function tokenFromHash(hash: string): string | null {
  const h = hash.startsWith('#') ? hash.slice(1) : hash;
  const t = new URLSearchParams(h).get('t');
  return t && TOKEN_RX.test(t) ? t : null;
}

/** Read the token from location.hash, then strip the fragment from the URL (history.replaceState). */
export function readAndStripPayToken(w: { location: { hash: string; pathname: string; search: string }; history: { replaceState: (d: unknown, u: string, url: string) => void } }): string | null {
  const t = tokenFromHash(w.location.hash || '');
  if (w.location.hash) w.history.replaceState(null, '', w.location.pathname + w.location.search);
  return t;
}

/** #18 nit: never render NaN/null for a bad stored quantity. */
export const qtyText = (q: unknown) => (typeof q === 'number' && Number.isFinite(q) && q >= 0 ? String(q) : '—');
