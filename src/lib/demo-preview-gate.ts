/**
 * Server-side gate for the view-only /demo routes (Designer preview).
 *
 * Read at request time from server env (Vercel sets VERCEL_ENV per deployment). Never a
 * NEXT_PUBLIC_* flag, which would be inlined into the client bundle at build time.
 * Production is always off, even if NODE_ENV were somehow 'development'.
 */
export function isDemoPreviewEnabled(
  env: { VERCEL_ENV?: string; NODE_ENV?: string } = process.env,
): boolean {
  if (env.VERCEL_ENV === 'production') return false;
  return env.VERCEL_ENV === 'preview' || env.NODE_ENV === 'development';
}
