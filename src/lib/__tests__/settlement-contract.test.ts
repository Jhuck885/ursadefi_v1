/**
 * Settlement + create/pay validation contract for Batch 1.
 * Network and DB are mocked at the boundary; pure ledger checks use verifyLedgerTx.
 */
import { describe, it, expect } from 'vitest';
import { verifyLedgerTx, txidFromPayload, isDestinationTag, creationFloorMs } from '../dal/verify-payload';
import { checkAmounts, invoiceQuote, feeQuote, isPayableStatus, isFeePayableStatus } from '../dal/pay-math';
import { canOwnerTransition } from '../dal/transitions';
import { calcPlatformFee, validateInvoiceAmount, PLATFORM_FEE_RATE, MIN_INVOICE_AMOUNT_USD } from '../constants';
import { feeCents } from '../money';

const DEST = 'rN7n7otQDd6FczFgLdlqtyMVrn3qthiXwH';
const TAG = 42_001;

function xrpLedger(opts: {
  drops: string;
  validated?: boolean;
  tag?: number;
  destination?: string;
  txid?: string;
  closeMs?: number;
}) {
  const txid = opts.txid ?? 'A'.repeat(64);
  return {
    validated: opts.validated ?? true,
    status: 'success',
    hash: txid,
    tx_json: {
      TransactionType: 'Payment',
      Account: 'rSenderXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      Destination: opts.destination ?? DEST,
      DestinationTag: opts.tag,
      Amount: opts.drops,
    },
    meta: {
      TransactionResult: 'tesSUCCESS',
      delivered_amount: opts.drops,
    },
    close_time_iso: opts.closeMs
      ? new Date(opts.closeMs).toISOString()
      : new Date('2026-10-27T12:00:00.000Z').toISOString(),
  };
}

describe('invoice create validation', () => {
  it('rejects below $25 subtotal; accepts at floor', () => {
    expect(MIN_INVOICE_AMOUNT_USD).toBe(25);
    expect(validateInvoiceAmount(24.99)).toMatch(/Minimum/);
    expect(validateInvoiceAmount(25)).toBeNull();
  });
  it('checkAmounts: total must equal subtotal + platform fee (rate constant)', () => {
    const sub = 100;
    const fee = feeCents(sub * 100) / 100;
    const total = sub + fee;
    const ok = checkAmounts({
      id: 'INV-OK',
      wallet_address: DEST,
      receiver: DEST,
      status: 'sent',
      items: [{ qty: 1, price: sub }],
      total,
    });
    expect(ok).toMatchObject({ ok: true, subtotalCents: 10000, feeCents: feeCents(10000) });
    const bad = checkAmounts({
      id: 'INV-BAD',
      wallet_address: DEST,
      receiver: DEST,
      status: 'sent',
      items: [{ qty: 1, price: sub }],
      total: sub, // missing fee
    });
    expect(bad.ok).toBe(false);
  });
  it('checkAmounts enforces $25 minimum on subtotal', () => {
    const r = checkAmounts({
      id: 'INV-SMALL',
      wallet_address: DEST,
      receiver: DEST,
      status: 'sent',
      items: [{ qty: 1, price: 10 }],
      total: 10 + calcPlatformFee(10),
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Minimum invoice amount/);
  });
});

describe('pay validation (quotes)', () => {
  it('invoiceQuote only for payable statuses; feeQuote only for fee-payable', () => {
    expect(isPayableStatus('sent')).toBe(true);
    expect(isPayableStatus('paid_fee_due')).toBe(false);
    expect(isFeePayableStatus('paid_fee_due')).toBe(true);
    expect(isFeePayableStatus('sent')).toBe(false);

    const fee = feeCents(10000) / 100;
    const row = {
      id: 'INV-Q',
      wallet_address: DEST,
      receiver: DEST,
      status: 'sent',
      items: [{ qty: 1, price: 100 }],
      total: 100 + fee,
    };
    expect(invoiceQuote(row as any).ok).toBe(true);
    expect(feeQuote({ ...row, status: 'paid_fee_due' } as any).ok).toBe(true);
    expect(invoiceQuote({ ...row, status: 'paid_fee_due' } as any).ok).toBe(false);
  });
});

describe('settlement verification (ledger mark-paid path)', () => {
  const baseExpect = {
    txid: 'A'.repeat(64),
    invoiceId: 'INV-SETTLE',
    destination: DEST,
    usd: 100 + feeCents(10000) / 100,
    xrpUsd: 2,
    memoType: 'ursadefi-invoice' as const,
    destinationTag: TAG,
    allowOverpay: true,
    lockedXrp: 50.5,
  };

  it('accepts validated XRP payment with matching destination tag and locked amount', () => {
    // 50.5 XRP = 50_500_000 drops
    const ledger = xrpLedger({ drops: '50500000', tag: TAG });
    const v = verifyLedgerTx(ledger, baseExpect);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.asset).toBe('XRP');
  });

  it('rejects unvalidated / pending ledger results (no state change)', () => {
    const ledger = xrpLedger({ drops: '50500000', tag: TAG, validated: false });
    const v = verifyLedgerTx(ledger, baseExpect);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.pending).toBe(true);
  });

  it('rejects wrong destination tag', () => {
    const ledger = xrpLedger({ drops: '50500000', tag: TAG + 1 });
    const v = verifyLedgerTx(ledger, { ...baseExpect, allowOverpay: false, lockedXrp: null, xrpUsd: 2 });
    // Without matching tag/memo, should fail
    expect(v.ok).toBe(false);
  });

  it('rejects underpayment on exchange path; overpay ok when allowOverpay', () => {
    const under = xrpLedger({ drops: '1000000', tag: TAG }); // 1 XRP << owed
    expect(verifyLedgerTx(under, baseExpect).ok).toBe(false);
    const over = xrpLedger({ drops: '60000000', tag: TAG }); // 60 XRP > 50.5 locked
    expect(verifyLedgerTx(over, baseExpect).ok).toBe(true);
  });

  it('txidFromPayload requires a signed payload with a 64-hex txid', () => {
    expect(txidFromPayload({ meta: { signed: false } }).ok).toBe(false);
    expect(txidFromPayload({ meta: { signed: true }, response: { txid: 'not-a-hash' } }).ok).toBe(false);
    const ok = txidFromPayload({ meta: { signed: true }, response: { txid: 'ab'.repeat(32) } });
    expect(ok).toEqual({ ok: true, txid: 'AB'.repeat(32) });
  });

  it('owner mark-paid transition only from sent/overdue -> paid_fee_due', () => {
    expect(canOwnerTransition('sent', 'paid_fee_due')).toBe(true);
    expect(canOwnerTransition('overdue', 'paid_fee_due')).toBe(true);
    expect(canOwnerTransition('draft', 'paid_fee_due')).toBe(false);
    expect(canOwnerTransition('paid_fee_due', 'settled')).toBe(false); // server-only
  });

  it('destination tag + creation floor helpers', () => {
    expect(isDestinationTag(TAG)).toBe(true);
    expect(isDestinationTag(0)).toBe(false);
    const floor = creationFloorMs('2026-10-27T12:00:00.000Z');
    expect(floor).toBe(Date.parse('2026-10-27T12:00:00.000Z') - 5 * 60_000);
  });

  it('fee rate constant is what checkAmounts uses (suite must not hardcode %)', () => {
    expect(PLATFORM_FEE_RATE).toBeGreaterThan(0);
    const fee = feeCents(10_000);
    expect(fee).toBe(Math.floor((10_000 * Math.round(PLATFORM_FEE_RATE * 10_000) + 5000) / 10000));
  });
});
