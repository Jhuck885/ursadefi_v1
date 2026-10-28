import 'server-only';
import { getPayableInvoice, getPaymentTxHash, markInvoicePaidVerified } from './invoices';
import { invoiceQuote, rowSubtotal } from './pay-math';
import { creationFloorMs, deliveredIsXrp, isDestinationTag, verifyLedgerTx } from './verify-payload';
import { fetchTaggedPayments } from '../xrpl-tx';
import { getXrpUsdAtLedger } from '../xrp-price';
import { depthCovers } from '../xrpl-price-core';
import { AuthStoreUnavailable, XRP_VALUATION_LIMIT, XRP_VALUATION_PREFIX, consumeAttempt } from '../auth-store';
import { DalError } from './core';
import { floorCentsIssued } from '../money';
import { isPilotCreatorAllowed, pilotDenyReason, readPilotStatus } from '../pilot';
import { MIN_INVOICE_AMOUNT_USD } from '../constants';

/** One XRP valuation run per invoice per 60 s (IP-independent). Store down -> no run (fail closed). */
export async function claimXrpValuation(invoiceId: string): Promise<boolean> {
  try {
    return (await consumeAttempt(`${XRP_VALUATION_PREFIX}${invoiceId}`, XRP_VALUATION_LIMIT)).ok;
  } catch (e) {
    if (e instanceof AuthStoreUnavailable) return false;
    throw e;
  }
}
export const XRP_PENDING = 'XRP payment found; its ledger price is not available yet, will retry';
export const XRP_THIN = 'XRP payment found; the XRP market was too thin at that moment to value it automatically, will retry';

export interface Shortfall {
  asset: 'XRP' | 'RLUSD';
  /** Amount received in that asset (XRP or RLUSD), as a display string. */
  received: string;
  /** USD value received (XRP: at the ledger price of the payment's own ledger). */
  receivedUsd: number;
  /** Still owed, rounded UP to the cent. */
  shortUsd: number;
  /** XRP only: the XRP/USD price used. */
  price?: number;
}
export type TagScanResult =
  | { paid: true; txid: string; asset: string; price?: number; payer?: 'agent' | 'human' }
  | { paid: false; reason: string; candidates: number; shortfall?: Shortfall };

/**
 * Drops an XRP payment must deliver to cover `usd` at `price`: delivered USD >= total, no tolerance.
 * Rounded up to the drop, so the shortfall can never be a fraction of a drop in the payer's favour.
 */
export const MAX_XRP_VALUATIONS = 3;

export function minDropsFor(usd: number, price: number): number | null {
  if (!(usd > 0) || !(price > 0) || !Number.isFinite(usd) || !Number.isFinite(price)) return null;
  // Integer-cents numerator avoids float noise in the total (25.25 -> 2525).
  const n = Math.ceil((Math.round(usd * 100) * 1e4) / price - 1e-7);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
const shortCents = (usd: number, got: number) => Math.max(0.01, Math.ceil(Math.round((usd - got) * 1e6) / 1e4) / 100);

type ScanDeps = {
  fetchTaggedPayments: typeof fetchTaggedPayments;
  getPaymentTxHash: typeof getPaymentTxHash;
  getXrpUsdAtLedger: typeof getXrpUsdAtLedger;
  claimXrpValuation: typeof claimXrpValuation;
};

const defaultDeps: ScanDeps = { fetchTaggedPayments, getPaymentTxHash, getXrpUsdAtLedger, claimXrpValuation };

/**
 * "Check for payment" for exchange payers (no Xaman txid). Token-scoped: needs invoice id + pay_token.
 * Scans the receiver's recent VALIDATED account_tx for Payments with the invoice's DestinationTag and
 * runs the same verifyLedgerTx rules (destination, delivered_amount, issuer, creation floor), with
 * overpayment accepted and underpayment refused.
 * - RLUSD (official issuer): exact cents, delivered >= total.
 * - XRP: valued at the XRPL on-ledger price AT THE PAYMENT'S OWN VALIDATED LEDGER (getXrpUsdAtLedger:
 *   same readings and PRICE_LIMITS as the live price, neighbouring anchors on failure). Paid only if
 *   delivered drops >= ceil(total / price). Never valued at a live price; if the price checks fail at
 *   every anchor the payment stays unmatched (pending) and is retried on the next check.
 * - USDC and anything else: refused.
 * The first passing tx marks the invoice paid
 * (payment_tx_hash is UNIQUE, so one tx can't pay two invoices).
 *
 * When the seller is on the agent-pay pilot allowlist (X402_ENABLED + X402_PILOT_WALLETS), an
 * exact-amount match is preferred and recorded as payer='agent'. Exchange / human paths still
 * allow overpay and record payer='human'. Agent payments require RLUSD.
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
  if (rowSubtotal(row) < MIN_INVOICE_AMOUNT_USD) {
    throw new DalError(409, `Minimum invoice amount is $${MIN_INVOICE_AMOUNT_USD}`);
  }
  const floor = creationFloorMs((row as { created_at?: unknown }).created_at);
  if (floor === null) throw new DalError(409, 'Invoice creation time unavailable');
  const txs = await deps.fetchTaggedPayments(quote.destination, tag, 200, floor);
  if (txs === null) throw new DalError(503, 'Ledger unavailable, try again shortly');

  const pilot = readPilotStatus();
  const agentOk = isPilotCreatorAllowed(row.wallet_address, pilot);

  // Agent path first: exact amount, pilot required, RLUSD only. Fall through on miss so humans can overpay.
  if (agentOk) {
    const agent = await tryMark(txs, row, quote, tag, floor, deps, { allowOverpay: false, payer: 'agent' });
    if (agent && agent.paid) return agent;
  } else if (pilot.enabled) {
    void pilotDenyReason(row.wallet_address, pilot);
  }

  const human = await tryMark(txs, row, quote, tag, floor, deps, { allowOverpay: true, payer: 'human' });
  if (human) return human;

  return { paid: false, reason: 'no payment with this destination tag yet', candidates: txs.length };
}

async function tryMark(
  txs: Record<string, any>[],
  row: Awaited<ReturnType<typeof getPayableInvoice>>,
  quote: Extract<ReturnType<typeof invoiceQuote>, { ok: true }>,
  tag: number,
  floor: number,
  deps: ScanDeps,
  opts: { allowOverpay: boolean; payer: 'agent' | 'human' },
): Promise<TagScanResult | null> {
  let last = 'no payment with this destination tag yet';
  let shortfall: Shortfall | undefined;
  let valuations = 0;
  let claimed: boolean | null = null;
  for (const t of txs) {
    const base = {
      txid: String(t.hash || ''),
      invoiceId: String(row.id),
      destination: quote.destination,
      usd: quote.total,
      notBeforeMs: floor,
      memoType: 'ursadefi-invoice' as const,
      destinationTag: tag,
      allowOverpay: opts.allowOverpay,
    };
    let price: number | undefined;
    let v;
    if (deliveredIsXrp(t)) {
      // Agent path is RLUSD-only; skip XRP entirely for agent matches.
      if (opts.payer === 'agent') {
        last = 'agent pay requires RLUSD';
        continue;
      }
      const pre = verifyLedgerTx(t, { ...base, asset: 'XRP', minDrops: 1 });
      if (!pre.ok) { last = pre.reason; continue; }
      if (valuations >= MAX_XRP_VALUATIONS) { last = XRP_PENDING; continue; }
      if (claimed === null) claimed = await deps.claimXrpValuation(String(row.id));
      if (!claimed) { last = XRP_PENDING; continue; }
      valuations += 1;
      const at = await deps.getXrpUsdAtLedger(Number(t.ledger_index));
      if (!at) { last = XRP_PENDING; continue; }
      if (!depthCovers(at.minDepthUsd, quote.total)) { last = XRP_THIN; continue; }
      price = at.price;
      const minDrops = minDropsFor(quote.total, at.price);
      if (!minDrops) { last = 'XRP payment found; could not value it'; continue; }
      v = verifyLedgerTx(t, { ...base, asset: 'XRP', minDrops });
      if (!v.ok && v.reason === 'underpaid') {
        const drops = Number((t.meta || t.metaData).delivered_amount);
        const receivedUsd = Math.floor((drops / 1e6) * at.price * 100) / 100;
        shortfall = { asset: 'XRP', received: (drops / 1e6).toFixed(6), receivedUsd, shortUsd: shortCents(quote.total, (drops / 1e6) * at.price), price: at.price };
      }
    } else {
      v = verifyLedgerTx(t, base);
      if (v.ok && v.asset !== 'RLUSD') { last = 'only RLUSD or XRP payments are accepted'; continue; }
      if (opts.payer === 'agent' && v.ok && v.asset !== 'RLUSD') {
        last = 'agent pay requires RLUSD';
        continue;
      }
      if (!v.ok && v.reason === 'underpaid') {
        const c = floorCentsIssued((t.meta || t.metaData).delivered_amount?.value);
        if (c !== null) {
          const want = Math.round(quote.total * 100);
          shortfall = { asset: 'RLUSD', received: (c / 100).toFixed(2), receivedUsd: c / 100, shortUsd: Math.max(1, want - c) / 100 };
        }
      }
    }
    if (v.ok) {
      if (opts.payer === 'agent' && v.asset !== 'RLUSD') {
        last = 'agent pay requires RLUSD';
        continue;
      }
      try {
        await markInvoicePaidVerified(String(row.id), v.txid, opts.payer);
      } catch (e) {
        if (e instanceof DalError && e.status === 409) { last = 'transaction already used for another invoice'; continue; }
        throw e;
      }
      const recorded = await deps.getPaymentTxHash(String(row.id));
      if (recorded !== v.txid.toUpperCase()) return { paid: false, reason: 'invoice no longer open', candidates: txs.length };
      return price
        ? { paid: true, txid: v.txid, asset: v.asset, price, payer: opts.payer }
        : { paid: true, txid: v.txid, asset: v.asset, payer: opts.payer };
    }
    last = v.reason;
  }
  if (shortfall) return { paid: false, reason: 'underpaid', candidates: txs.length, shortfall };
  if (txs.length > 0 && last !== 'no payment with this destination tag yet') {
    return { paid: false, reason: last, candidates: txs.length };
  }
  return null;
}
