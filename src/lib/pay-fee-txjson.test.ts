import { describe, expect, it } from 'vitest';
import { buildPayFeeTxJson } from './pay-fee-txjson';
import { decodeFeeMemo, fromMemoHex, FEE_MEMO_TYPE } from './fee-memo';
import { RLUSD_CURRENCY_HEX } from './stablecoins';
import { calcPlatformFee, MIN_INVOICE_AMOUNT_USD } from './constants';

const DEST = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe'; // faucet classic (fixture only)
const SELLER = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const AT = new Date('2026-10-27T12:00:00.000Z');
const FEE_USD = calcPlatformFee(MIN_INVOICE_AMOUNT_USD);
const FEE_VALUE = FEE_USD.toFixed(6);
const AMOUNT = {
  currency: RLUSD_CURRENCY_HEX,
  issuer: 'rTestIssuer1111111111111111111111',
  value: FEE_VALUE,
};

describe('buildPayFeeTxJson', () => {
  const tx = buildPayFeeTxJson({
    destination: DEST,
    amount: AMOUNT,
    invoiceId: 'INV-test-fee-leg',
    feeUsd: FEE_USD,
    assetSymbol: 'RLUSD',
    wallet: SELLER,
    at: AT,
  });

  it('is a Payment to the supplied destination with the supplied Amount', () => {
    expect(tx.TransactionType).toBe('Payment');
    expect(tx.Account).toBe('');
    expect(tx.Destination).toBe(DEST);
    expect(tx.Amount).toEqual(AMOUNT);
  });

  it('carries both memo types: platform-fee and urn:ursadefi:fee', () => {
    expect(tx.Memos).toHaveLength(2);
    const types = tx.Memos.map((m) => fromMemoHex(m.Memo.MemoType));
    expect(types).toEqual(['platform-fee', FEE_MEMO_TYPE]);
  });

  it('platform-fee memo carries invoiceId / feeUsd / asset', () => {
    const data = JSON.parse(fromMemoHex(tx.Memos[0].Memo.MemoData));
    expect(data).toEqual({ invoiceId: 'INV-test-fee-leg', feeUsd: FEE_USD, asset: 'RLUSD' });
  });

  it('urn:ursadefi:fee memo decodes with fee_amount matching Amount.value', () => {
    const decoded = decodeFeeMemo(tx.Memos[1].Memo);
    expect(decoded?.invoice_id).toBe('INV-test-fee-leg');
    expect(decoded?.wallet).toBe(SELLER);
    expect(decoded?.fee_amount).toBe(FEE_VALUE);
    expect(decoded?.fee_currency).toBe('RLUSD');
    expect(decoded?.timestamp).toBe(AT.toISOString());
  });

  it('honors an explicit Account when provided', () => {
    const signed = buildPayFeeTxJson({
      destination: DEST,
      amount: AMOUNT,
      invoiceId: 'INV-x',
      feeUsd: FEE_USD,
      assetSymbol: 'RLUSD',
      wallet: SELLER,
      account: SELLER,
    });
    expect(signed.Account).toBe(SELLER);
  });
});
