/**
 * Display-only formatting for the gated screens (build-spec rev2 §0.1, §0.2).
 * Pure presentation: never used for money maths, validation or anything sent to the server.
 */

/** USD: `$` + thousands separator + 2 decimals ($1,500.00). Non-numbers render as an em dash. */
export function fmtUsd(n: unknown): string {
  const v = typeof n === 'string' ? Number(n) : n;
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${v < 0 ? '−' : ''}$${s}`;
}

/**
 * Approximate crypto amount (no ≈, no symbol): 2 decimals; below 0.01, 2 significant digits
 * (0.0010) so an approximate value never shows as 0.00.
 */
export function fmtApprox(n: unknown): string {
  const v = typeof n === 'string' ? Number(n) : n;
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a > 0 && a < 0.01) {
    const decimals = Math.max(2, 1 - Math.floor(Math.log10(a)));
    return v.toFixed(decimals);
  }
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Middle-truncated wallet address: first 6 … last 4. */
export function shortAddress(a?: string | null): string {
  if (!a) return '';
  return a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

export type ChipTone = 'neutral' | 'info' | 'danger' | 'warning' | 'success' | 'accent';

/** Sentence-case status label and chip tone for a raw invoice status (§0.2). */
export function statusChip(status?: string | null): { label: string; tone: ChipTone } {
  const s = String(status || 'draft').toLowerCase();
  if (s === 'minted') return { label: 'Minted', tone: 'accent' };
  if (s === 'burned') return { label: 'Burned', tone: 'neutral' };
  if (s === 'settled') return { label: 'Settled', tone: 'success' };
  if (s === 'paid_fee_due' || s === 'paid' || s === 'activated') return { label: 'Fee due', tone: 'warning' };
  if (s === 'sent') return { label: 'Sent', tone: 'info' };
  if (s === 'overdue') return { label: 'Overdue', tone: 'danger' };
  if (s === 'draft') return { label: 'Draft', tone: 'neutral' };
  const words = s.replace(/_/g, ' ');
  return { label: words.charAt(0).toUpperCase() + words.slice(1), tone: 'neutral' };
}
