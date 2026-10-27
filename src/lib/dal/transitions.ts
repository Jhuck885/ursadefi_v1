/**
 * Status transitions the invoice OWNER may request directly.
 * - 'settled' is never owner-settable: only the server fee verification sets it.
 * - 'paid_fee_due' by the owner = "mark paid manually / detected on ledger". It only makes
 *   the owner's own fee due, so it is not a privilege gain. Payer payments are verified
 *   server-side (verify-payment) instead.
 * - 'minted' from fee-due states (paid_fee_due / paid / activated), or from settled only when fee_paid_at is set (DAL check). The invoice is paid and the
 *   mint flow then collects the fee. Not from draft/sent/overdue (unpaid), settled (would overwrite
 *   the settled marker before 0003) or burned. Note: InvoiceForm's "mint now" on a brand-new draft
 *   still mints on-chain but its DB status update is refused; the row stays draft (follow-up: gate
 *   the form mint button on paid status).
 */
const RULES: Record<string, string[]> = {
  sent: ['draft'],
  overdue: ['sent'],
  // Manual 'Mark as paid' (0008): only an open invoice. The platform fee stays owed (paid_fee_due).
  paid_fee_due: ['sent', 'overdue'],
  // 'settled' only when fee_paid_at IS NOT NULL: enforced in setMyInvoiceStatus (fails closed).
  minted: ['paid_fee_due', 'paid', 'activated', 'settled'],
  burned: ['minted'],
};

export function canOwnerTransition(from: string | null | undefined, to: string): boolean {
  const f = String(from || '').toLowerCase();
  return (RULES[to] ?? []).includes(f);
}
