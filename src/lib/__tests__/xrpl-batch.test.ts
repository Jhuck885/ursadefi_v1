import { describe, it, expect } from 'vitest';
import {
  TF_ALL_OR_NOTHING,
  TF_INNER_BATCH_TXN,
  TF_PARTIAL_PAYMENT,
  buildAtomicSplitBatchTx,
  verifyBatchSplitTx,
} from '../xrpl-batch';
import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER } from '../stablecoins';
import { hex } from '../dal/verify-payload';

const SELLER = 'rBobBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const FEE_WALLET = 'rFeeReceiverXXXXXXXXXXXXXXXXXXXX';
const PAYER = 'rAliceAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const TXID = 'A'.repeat(64);

describe('xrpl-batch XLS-56 atomic split', () => {
  it('builds a valid tfAllOrNothing Batch with 2 tfInnerBatchTxn Payment legs', () => {
    const tx = buildAtomicSplitBatchTx({
      account: PAYER,
      invoiceId: 'INV-BATCH-1',
      sellerDestination: SELLER,
      destinationTag: 424242,
      feeDestination: FEE_WALLET,
      subtotalAmount: { currency: RLUSD_CURRENCY_HEX, issuer: RLUSD_ISSUER, value: '100' },
      feeAmount: { currency: RLUSD_CURRENCY_HEX, issuer: RLUSD_ISSUER, value: '0.5' },
      subtotalUsd: 100,
      feeUsd: 0.5,
      assetSymbol: 'RLUSD',
    });

    expect(tx.TransactionType).toBe('Batch');
    expect(tx.Flags).toBe(TF_ALL_OR_NOTHING);
    expect(tx.RawTransactions).toHaveLength(2);
    const [leg1, leg2] = tx.RawTransactions.map((r) => r.RawTransaction);
    expect(leg1.Flags).toBe(TF_INNER_BATCH_TXN);
    expect(leg1.Fee).toBe('0');
    expect(leg1.SigningPubKey).toBe('');
    expect(leg1.Destination).toBe(SELLER);
    expect(leg1.DestinationTag).toBe(424242);
    expect(leg2.Flags).toBe(TF_INNER_BATCH_TXN);
    expect(leg2.Destination).toBe(FEE_WALLET);
    expect(leg2.Memos[0].Memo.MemoType).toBe(hex('platform-fee'));
  });

  it('verifies a validated RLUSD Batch transaction and rejects tampered legs', () => {
    const built = buildAtomicSplitBatchTx({
      account: PAYER,
      invoiceId: 'INV-BATCH-1',
      sellerDestination: SELLER,
      destinationTag: 424242,
      feeDestination: FEE_WALLET,
      subtotalAmount: { currency: RLUSD_CURRENCY_HEX, issuer: RLUSD_ISSUER, value: '100' },
      feeAmount: { currency: RLUSD_CURRENCY_HEX, issuer: RLUSD_ISSUER, value: '0.5' },
      subtotalUsd: 100,
      feeUsd: 0.5,
      assetSymbol: 'RLUSD',
    });

    const ledgerTx = {
      ...built,
      hash: TXID,
      validated: true,
      close_time_iso: '2026-12-17T00:00:00Z',
      meta: { TransactionResult: 'tesSUCCESS' },
    };

    const ok = verifyBatchSplitTx(ledgerTx, {
      txid: TXID,
      invoiceId: 'INV-BATCH-1',
      sellerDestination: SELLER,
      feeDestination: FEE_WALLET,
      subtotalUsd: 100,
      feeUsd: 0.5,
      destinationTag: 424242,
    });
    expect(ok).toMatchObject({ ok: true, txid: TXID, asset: 'RLUSD' });

    // Reject missing tfAllOrNothing
    const notAtomic = verifyBatchSplitTx(
      { ...ledgerTx, Flags: 0 },
      { txid: TXID, invoiceId: 'INV-BATCH-1', sellerDestination: SELLER, feeDestination: FEE_WALLET, subtotalUsd: 100, feeUsd: 0.5 },
    );
    expect(notAtomic.ok).toBe(false);

    // Reject tfPartialPayment on inner leg
    const partialLeg = structuredClone(ledgerTx);
    partialLeg.RawTransactions[0].RawTransaction.Flags |= TF_PARTIAL_PAYMENT;
    expect(
      verifyBatchSplitTx(partialLeg, {
        txid: TXID,
        invoiceId: 'INV-BATCH-1',
        sellerDestination: SELLER,
        feeDestination: FEE_WALLET,
        subtotalUsd: 100,
        feeUsd: 0.5,
      }).ok,
    ).toBe(false);

    // Reject wrong fee destination
    const wrongFeeDest = structuredClone(ledgerTx);
    wrongFeeDest.RawTransactions[1].RawTransaction.Destination = SELLER;
    expect(
      verifyBatchSplitTx(wrongFeeDest, {
        txid: TXID,
        invoiceId: 'INV-BATCH-1',
        sellerDestination: SELLER,
        feeDestination: FEE_WALLET,
        subtotalUsd: 100,
        feeUsd: 0.5,
      }).ok,
    ).toBe(false);
  });

  it('verifies XRP Batch quotes in exact drops', () => {
    const built = buildAtomicSplitBatchTx({
      account: PAYER,
      invoiceId: 'INV-BATCH-XRP',
      sellerDestination: SELLER,
      feeDestination: FEE_WALLET,
      subtotalAmount: '50000000',
      feeAmount: '250000',
      subtotalUsd: 100,
      feeUsd: 0.5,
      assetSymbol: 'XRP',
    });

    const ledgerTx = {
      ...built,
      hash: TXID,
      validated: true,
      meta: { TransactionResult: 'tesSUCCESS' },
    };

    const pass = verifyBatchSplitTx(ledgerTx, {
      txid: TXID,
      invoiceId: 'INV-BATCH-XRP',
      sellerDestination: SELLER,
      feeDestination: FEE_WALLET,
      subtotalUsd: 100,
      feeUsd: 0.5,
      asset: 'XRP',
      minSubtotalDrops: 50_000_000,
      minFeeDrops: 250_000,
    });
    expect(pass).toMatchObject({ ok: true, asset: 'XRP' });

    const short = verifyBatchSplitTx(ledgerTx, {
      txid: TXID,
      invoiceId: 'INV-BATCH-XRP',
      sellerDestination: SELLER,
      feeDestination: FEE_WALLET,
      subtotalUsd: 100,
      feeUsd: 0.5,
      asset: 'XRP',
      minSubtotalDrops: 50_000_001,
      minFeeDrops: 250_000,
    });
    expect(short.ok).toBe(false);
  });
});
