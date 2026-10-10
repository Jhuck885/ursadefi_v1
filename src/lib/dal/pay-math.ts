import { calcPlatformFee, PLATFORM_FEE_RATE, validateInvoiceAmount } from '../constants';

/** Shape of a public.invoices row as stored (subset used for payment). */
export interface InvoiceRow {
  id: string;
  wallet_address: string;
  items?: { desc?: string; qty?: number; price?: number }[] | null;
  total: number | string | null;
  xrp_amount?: number | string | null;
  receiver?: string | null;
  status?: string | null;
}

/**
 * Service subtotal, derived only from server-stored data: sum of line items,
 * falling back to total / (1 + fee rate). Never from the request body.
 */
export function rowSubtotal(row: InvoiceRow): number {
  const items = Array.isArray(row.items) ? row.items : [];
  const fromItems = items.reduce((s, i) => s + (Number(i?.qty ?? 1) || 0) * (Number(i?.price) || 0), 0);
  if (fromItems > 0) return Math.round(fromItems * 100) / 100;
  const total = Number(row.total) || 0;
  return Math.round((total / (1 + PLATFORM_FEE_RATE)) * 100) / 100;
}

export type PayQuote =
  | { ok: true; subtotal: number; feeUsd: number; total: number; destination: string; xrpPerUsd: number | null }
  | { ok: false; error: string };

/** Fee quote for the invoice owner (pay-fee). $25 minimum on subtotal, 1% fee, no floor. */
export function feeQuote(row: InvoiceRow): PayQuote {
  const subtotal = rowSubtotal(row);
  const err = validateInvoiceAmount(subtotal);
  if (err) return { ok: false, error: err };
  const feeUsd = calcPlatformFee(subtotal);
  if (feeUsd <= 0) return { ok: false, error: 'No platform fee due' };
  const total = Number(row.total) || 0;
  const xrp = Number(row.xrp_amount) || 0;
  return {
    ok: true,
    subtotal,
    feeUsd,
    total,
    destination: '',
    xrpPerUsd: xrp > 0 && total > 0 ? xrp / total : null,
  };
}

/** Payment quote for the payer (pay-invoice): amount and destination come from the stored row. */
export function invoiceQuote(row: InvoiceRow): PayQuote {
  const subtotal = rowSubtotal(row);
  const err = validateInvoiceAmount(subtotal);
  if (err) return { ok: false, error: err };
  const total = Number(row.total) || 0;
  if (!Number.isFinite(total) || total <= 0) return { ok: false, error: 'Invalid amount' };
  const destination = String(row.receiver || row.wallet_address || '').trim();
  if (!destination.startsWith('r')) return { ok: false, error: 'Invalid destination address' };
  if (['paid', 'settled', 'burned', 'cancelled'].includes(String(row.status || '').toLowerCase())) {
    return { ok: false, error: 'Invoice is not payable' };
  }
  return { ok: true, subtotal, feeUsd: calcPlatformFee(subtotal), total, destination, xrpPerUsd: null };
}
