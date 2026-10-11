import 'server-only';
import { getPayableInvoice, getPaymentTxHash, markInvoicePaidVerified } from './invoices';
import { invoiceQuote } from './pay-math';
import { creationFloorMs, deliveredIsXrp, isDestinationTag, verifyLedgerTx } from './verify-payload';
import { fetchTaggedPayments } from '../xrpl-tx';
import { DalError } from './core';

export type TagScanResult =
  | { paid: true; txid: string; asset: string }
  | { paid: false; reason: string; candidates: number };

/**
 * "Check for payment" for exchange payers (no Xaman txid). Token-scoped: needs invoice id + pay_token.
 * Scans the receiver's recent VALIDATED account_tx for Payments with the invoice's DestinationTag and
 * runs the same verifyLedgerTx rules (destination, delivered_amount, issuer, cents), with overpayment
 * accepted and underpayment refused. RLUSD only: XRP (no locked quote on this path) and any other
 * asset are never matched; the owner can still mark the invoice paid by hand. The first passing tx marks the invoice paid
 * (payment_tx_hash is UNIQUE, so one tx can't pay two invoices).
 */
export async function scanForTaggedPayment(invoiceId: unknown, payToken: unknown, deps = { fetchTaggedPayments, getPaymentTxHash }): Promise<TagScanResult> {
  const row = await getPayableInvoice(invoiceId, payToken);
  const tag = Number(row.destination_tag);
  if (!isDestinationTag(tag)) throw new DalError(409, 'This invoice has no destination tag');
  const quote = invoiceQuote(row);
  if (!quote.ok) throw new DalError(409, quote.error);
  const floor = creationFloorMs((row as { created_at?: unknown }).created_at);
  if (floor === null) throw new DalError(409, 'Invoice creation time unavailable');
  const txs = await deps.fetchTaggedPayments(quote.destination, tag, 200, floor);
  if (txs === null) throw new DalError(503, 'Ledger unavailable, try again shortly');
  let last = 'no payment with this destination tag yet';
  for (const t of txs) {
    if (deliveredIsXrp(t)) { last = 'exchange payments must be in RLUSD'; continue; }
    const v = verifyLedgerTx(t, {
      txid: String(t.hash || ''),
      invoiceId: String(row.id),
      destination: quote.destination,
      usd: quote.total,
      notBeforeMs: floor,
      memoType: 'ursadefi-invoice',
      destinationTag: tag,
      allowOverpay: true,
    });
    if (v.ok && v.asset !== 'RLUSD') { last = 'exchange payments must be in RLUSD'; continue; }
    if (v.ok) {
      try {
        await markInvoicePaidVerified(String(row.id), v.txid);
      } catch (e) {
        if (e instanceof DalError && e.status === 409) { last = 'transaction already used for another invoice'; continue; }
        throw e;
      }
      // Only report paid if this tx is the one recorded (another path may have closed it first).
      const recorded = await deps.getPaymentTxHash(String(row.id));
      if (recorded !== v.txid.toUpperCase()) return { paid: false, reason: 'invoice no longer open', candidates: txs.length };
      return { paid: true, txid: v.txid, asset: v.asset };
    }
    last = v.reason;
  }
  return { paid: false, reason: last, candidates: txs.length };
}
