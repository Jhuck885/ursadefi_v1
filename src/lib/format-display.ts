/**
 * Display-only formatting for the gated screens (build-spec rev2 §0.1, §0.2).
 * Pure presentation: never used for money maths, validation or anything sent to the server.
 */

import { statusLabel } from './invoice-status';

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

/** USD market price (rail): under $1.00 shows 4 decimals ($0.5123); $1 and up uses fmtUsd (2 decimals). */
export function fmtUsdPrice(n: unknown): string {
  const v = typeof n === 'string' ? Number(n) : n;
  if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1) return `$${v.toFixed(4)}`;
  return fmtUsd(v);
}

/** Middle-truncated wallet address: first 6 … last 4. */
export function shortAddress(a?: string | null): string {
  if (!a) return '';
  return a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

export type ChipTone = 'neutral' | 'info' | 'danger' | 'warning' | 'success' | 'accent';

/** Owner-side chip tone per raw status (§0.2). Labels come from invoice-status.statusLabel. */
const OWNER_TONE: Record<string, ChipTone> = {
  minted: 'accent', burned: 'neutral', settled: 'success', paid_fee_due: 'warning', paid: 'warning', activated: 'warning',
  sent: 'info', overdue: 'danger', draft: 'neutral',
};

const sentenceCase = (t: string) => { const w = t.replace(/_/g, ' '); return w.charAt(0).toUpperCase() + w.slice(1); };

/** Owner-side chip: statusLabel() sentence-cased, plus a tone. */
export function statusChip(status?: string | null): { label: string; tone: ChipTone } {
  const s = String(status || 'draft').toLowerCase();
  return { label: sentenceCase(statusLabel(s)), tone: OWNER_TONE[s] ?? 'neutral' };
}

/** Statuses the payer sees as paid: the client's money has arrived (the fee and NFT steps are the owner's). */
const PAYER_PAID = new Set(['paid_fee_due', 'paid', 'activated', 'settled', 'minted', 'burned']);
export function isPayerPaid(status?: string | null): boolean {
  return PAYER_PAID.has(String(status || '').toLowerCase());
}

/** Payer-side chip (/pay): once the client has paid, show "Paid". */
export function payerStatusChip(status?: string | null): { label: string; tone: ChipTone } {
  if (isPayerPaid(status)) return { label: 'Paid', tone: 'success' };
  return statusChip(status);
}
