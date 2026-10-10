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

/** Statuses where the client (payer) may still pay the invoice. Allow-list. */
export const PAYABLE_INVOICE_STATUSES = ['sent', 'overdue'] as const;
/**
 * Statuses where the owner may pay the platform fee. Allow-list.
 * 'minted' is kept for the legacy auto-fee-after-mint flow in InvoiceForm.
 */
export const FEE_PAYABLE_STATUSES = ['paid_fee_due', 'paid', 'activated', 'minted'] as const;

/** Max deviation of stored xrp_amount from total / live price. */
export const XRP_TOLERANCE = 0.1;

// A missing status is NOT treated as draft/payable.
const norm = (s?: string | null) => (s || '').toLowerCase();
export const isPayableStatus = (s?: string | null) => (PAYABLE_INVOICE_STATUSES as readonly string[]).includes(norm(s));
export const isFeePayableStatus = (s?: string | null) => (FEE_PAYABLE_STATUSES as readonly string[]).includes(norm(s));

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * Validates stored amounts and returns { subtotal, total } from server data only.
 * Rejects negative / non-finite line items and a total that is not subtotal x (1 + fee) within 1 cent.
 */
export function checkAmounts(row: InvoiceRow): { ok: true; subtotal: number; total: number } | { ok: false; error: string } {
  const items = Array.isArray(row.items) ? row.items : [];
  if (items.length === 0) return { ok: false, error: 'Invoice has no line items' };
  let sum = 0;
  for (const i of items) {
    const qty = Number(i?.qty ?? 1);
    const price = Number(i?.price);
    if (!Number.isFinite(qty) || !Number.isFinite(price) || qty < 0 || price < 0) {
      return { ok: false, error: 'Invalid line item' };
    }
    sum += qty * price;
  }
  const subtotal = cents(sum);
  const amountErr = validateInvoiceAmount(subtotal);
  if (amountErr) return { ok: false, error: amountErr };
  const total = Number(row.total);
  if (!Number.isFinite(total)) return { ok: false, error: 'Invalid amount' };
  const expected = cents(subtotal + calcPlatformFee(subtotal));
  if (Math.abs(total - expected) > 0.01 + 1e-9) {
    return { ok: false, error: 'Invoice total does not match its line items' };
  }
  return { ok: true, subtotal, total: cents(total) };
}

/** Kept for compatibility: subtotal from stored line items, else total / (1 + rate). */
export function rowSubtotal(row: InvoiceRow): number {
  const items = Array.isArray(row.items) ? row.items : [];
  const fromItems = items.reduce((s, i) => s + (Number(i?.qty ?? 1) || 0) * (Number(i?.price) || 0), 0);
  if (fromItems > 0) return cents(fromItems);
  return cents((Number(row.total) || 0) / (1 + PLATFORM_FEE_RATE));
}

export type PayQuote =
  | { ok: true; subtotal: number; feeUsd: number; total: number; destination: string }
  | { ok: false; error: string; status?: number };

/** Fee quote for the invoice owner (pay-fee). */
export function feeQuote(row: InvoiceRow): PayQuote {
  if (!isFeePayableStatus(row.status)) return { ok: false, error: 'Platform fee is not payable for this invoice', status: 409 };
  const a = checkAmounts(row);
  if (!a.ok) return a;
  const feeUsd = calcPlatformFee(a.subtotal);
  if (feeUsd <= 0) return { ok: false, error: 'No platform fee due' };
  return { ok: true, subtotal: a.subtotal, feeUsd, total: a.total, destination: '' };
}

/** Payment quote for the payer (pay-invoice): amount and destination come from the stored row. */
export function invoiceQuote(row: InvoiceRow): PayQuote {
  if (!isPayableStatus(row.status)) return { ok: false, error: 'Invoice is not payable', status: 409 };
  const a = checkAmounts(row);
  if (!a.ok) return a;
  const destination = String(row.receiver || row.wallet_address || '').trim();
  if (!destination.startsWith('r')) return { ok: false, error: 'Invalid destination address' };
  return { ok: true, subtotal: a.subtotal, feeUsd: calcPlatformFee(a.subtotal), total: a.total, destination };
}

/**
 * XRP amount for a USD total at a live price. If a stored xrp_amount is given it must be
 * within XRP_TOLERANCE of the live conversion. No price -> refuse.
 */
export function xrpForUsd(
  usd: number,
  xrpUsd: number | null,
  storedXrp?: number | string | null,
): { ok: true; xrp: number } | { ok: false; error: string } {
  if (!xrpUsd || !Number.isFinite(xrpUsd) || xrpUsd <= 0) {
    return { ok: false, error: 'XRP price unavailable; pay with RLUSD or USDC, or try again later' };
  }
  const live = parseFloat((usd / xrpUsd).toFixed(6));
  if (!Number.isFinite(live) || live <= 0) return { ok: false, error: 'Invalid XRP amount' };
  if (storedXrp !== undefined && storedXrp !== null && storedXrp !== '') {
    const s = Number(storedXrp);
    if (!Number.isFinite(s) || s <= 0 || Math.abs(s - live) / live > XRP_TOLERANCE) {
      return { ok: false, error: 'Stored XRP amount is out of date; pay with RLUSD or USDC' };
    }
    return { ok: true, xrp: s };
  }
  return { ok: true, xrp: live };
}
