import 'server-only';
import { getPayableInvoice, getPaymentTxHash, markInvoicePaidVerified } from './invoices';
import { invoiceQuote } from './pay-math';
import { creationFloorMs, deliveredIsXrp, isDestinationTag, verifyLedgerTx } from './verify-payload';
import { fetchTaggedPayments } from '../xrpl-tx';
import { getXrpUsd } from '../xrp-price';
import { DalError } from './core';
import { isPilotCreatorAllowed, pilotDenyReason, readPilotStatus } from '../pilot';
import { MIN_INVOICE_AMOUNT_USD } from '../constants';
import { rowSubtotal } from './pay-math';

export type TagScanResult =
  | { paid: true; txid: string; asset: string; payer?: 'agent' | 'human' }
  | { paid: false; reason: string; candidates: number };

type ScanDeps = {
  fetchTaggedPayments: typeof fetchTaggedPayments;
  getXrpUsd: typeof getXrpUsd;
  getPaymentTxHash: typeof getPaymentTxHash;
};

const defaultDeps: ScanDeps = { fetchTaggedPayments, getXrpUsd, getPaymentTxHash };

/**
 * "Check for payment" for exchange payers (no Xaman txid). Token-scoped: needs invoice id + pay_token.
 * Scans the receiver's recent VALIDATED account_tx for Payments with the invoice's DestinationTag and
 * runs the same verifyLedgerTx rules (destination, delivered_amount, issuer, cents / XRP price), with
 * overpayment accepted and underpayment refused. The first passing tx marks the invoice paid
 * (payment_tx_hash is UNIQUE, so one tx can't pay two invoices).
 *
 * When the seller is on the agent-pay pilot allowlist (X402_ENABLED + X402_PILOT_WALLETS), an
 * exact-amount match is preferred and recorded as payer='agent'. Exchange / human paths still
 * allow overpay and record payer='human'.
 */
export async function scanForTaggedPayment(
  invoiceId: unknown,
  payToken: unknown,
  deps: ScanDeps = defaultDeps,
): Promise<TagScanResult> {
  const row = await getPayableInvoice(invoiceId, payToken);
  const tag = Number(row.destination_tag);
  if (!isDestinationTag(tag)) throw new DalError(409, 'This invoice has no destination tag');
  const quote = invoiceQuote(row);
  if (!quote.ok) throw new DalError(409, quote.error);
  // $25 floor on the agent path (and generally): checkAmounts already enforces it via invoiceQuote.
  if (rowSubtotal(row) < MIN_INVOICE_AMOUNT_USD) {
    throw new DalError(409, `Minimum invoice amount is $${MIN_INVOICE_AMOUNT_USD}`);
  }
  const floor = creationFloorMs((row as { created_at?: unknown }).created_at);
  if (floor === null) throw new DalError(409, 'Invoice creation time unavailable');
  const lockedXrp = Number(row.xrp_amount);
  const hasLocked = Number.isFinite(lockedXrp) && lockedXrp > 0;
  const txs = await deps.fetchTaggedPayments(quote.destination, tag, 200, floor);
  if (txs === null) throw new DalError(503, 'Ledger unavailable, try again shortly');

  const pilot = readPilotStatus();
  const agentOk = isPilotCreatorAllowed(row.wallet_address, pilot);

  // Agent path first: exact amount, pilot required. Only short-circuit when paid.
  // Failed agent matches fall through so exchange overpay still works for humans.
  if (agentOk) {
    const agent = await tryMark(txs, row, quote, tag, floor, hasLocked, lockedXrp, deps, {
      allowOverpay: false,
      payer: 'agent',
    });
    if (agent && agent.paid) return agent;
  } else if (pilot.enabled) {
    // Enabled but this seller is not allowlisted: do not treat as agent; fall through to exchange.
    void pilotDenyReason(row.wallet_address, pilot);
  }

  const human = await tryMark(txs, row, quote, tag, floor, hasLocked, lockedXrp, deps, {
    allowOverpay: true,
    payer: 'human',
  });
  if (human && human.paid) return human;
  if (human && !human.paid) return human;

  return { paid: false, reason: 'no payment with this destination tag yet', candidates: txs.length };
}

async function tryMark(
  txs: Record<string, any>[],
  row: Awaited<ReturnType<typeof getPayableInvoice>>,
  quote: Extract<ReturnType<typeof invoiceQuote>, { ok: true }>,
  tag: number,
  floor: number,
  hasLocked: boolean,
  lockedXrp: number,
  deps: ScanDeps,
  opts: { allowOverpay: boolean; payer: 'agent' | 'human' },
): Promise<TagScanResult | null> {
  let last = 'no payment with this destination tag yet';
  for (const t of txs) {
    const v = verifyLedgerTx(t, {
      txid: String(t.hash || ''),
      invoiceId: String(row.id),
      destination: quote.destination,
      usd: quote.total,
      xrpUsd: deliveredIsXrp(t) && !hasLocked ? await deps.getXrpUsd() : null,
      lockedXrp: hasLocked ? lockedXrp : null,
      notBeforeMs: floor,
      memoType: 'ursadefi-invoice',
      destinationTag: tag,
      allowOverpay: opts.allowOverpay,
    });
    if (!v.ok) {
      last = v.reason;
      continue;
    }
    // Agent payments: RLUSD only (testnet issuer via effectiveRlusdIssuer).
    if (opts.payer === 'agent' && v.asset !== 'RLUSD') {
      last = 'agent pay requires RLUSD';
      continue;
    }
    try {
      await markInvoicePaidVerified(String(row.id), v.txid, opts.payer);
    } catch (e) {
      if (e instanceof DalError && e.status === 409) {
        last = 'transaction already used for another invoice';
        continue;
      }
      throw e;
    }
    const recorded = await deps.getPaymentTxHash(String(row.id));
    if (recorded !== v.txid.toUpperCase()) {
      return { paid: false, reason: 'invoice no longer open', candidates: txs.length };
    }
    return { paid: true, txid: v.txid, asset: v.asset, payer: opts.payer };
  }
  // Expose last reason only when we found candidates but none passed (caller may ignore).
  if (txs.length > 0 && last !== 'no payment with this destination tag yet') {
    return { paid: false, reason: last, candidates: txs.length };
  }
  return null;
}
