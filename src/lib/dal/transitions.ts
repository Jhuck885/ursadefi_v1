/**
 * Status transitions the invoice OWNER may request directly.
 * - 'settled' is never owner-settable: only the server fee verification sets it.
 * - 'paid_fee_due' by the owner = "mark paid manually / detected on ledger". It only makes
 *   the owner's own fee due, so it is not a privilege gain. Payer payments are verified
 *   server-side (verify-payment) instead.
 * - Minting is allowed from any live state because the UI mints drafts directly.
 */
const RULES: Record<string, string[]> = {
  sent: ['draft'],
  overdue: ['sent'],
  paid_fee_due: ['draft', 'sent', 'overdue'],
  minted: ['draft', 'sent', 'overdue', 'paid_fee_due', 'paid', 'activated', 'settled'],
  burned: ['minted'],
};

export function canOwnerTransition(from: string | null | undefined, to: string): boolean {
  const f = String(from || '').toLowerCase();
  return (RULES[to] ?? []).includes(f);
}
