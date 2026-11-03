import type { Invoice } from '@/types';

/** Unpaid invoices that preferred Circle USDC before VERT dropped it (2026-11-03). */
export const LEGACY_USDC_UNPAID_MESSAGE =
  'USDC is no longer accepted for payment. This invoice still opens — pay with RLUSD (default) or XRP instead.';

export function isLegacyUsdcInvoice(
  inv: Pick<Invoice, 'currency' | 'settlement_rail'> | { currency?: string | null; settlement_rail?: string | null } | null | undefined,
): boolean {
  if (!inv) return false;
  const cur = String(inv.currency || '').toUpperCase();
  const rail = String(inv.settlement_rail || '').toLowerCase();
  return cur === 'USDC' || rail === 'xrpl_usdc';
}
