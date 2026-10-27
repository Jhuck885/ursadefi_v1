/**
 * Pure Payment txjson for the platform-fee leg.
 * Used by /api/xaman/pay-fee and by the opt-in testnet fee-leg e2e.
 * No network, no env, no Xaman — Amount/Destination are caller-supplied.
 */
import { buildFeeMemo, toMemoHex } from './fee-memo';

export type PayFeeAmount = string | { currency: string; issuer: string; value: string };

export interface BuildPayFeeTxJsonInput {
  /** XRPL classic address that receives the fee (caller supplies; never hardcode prod). */
  destination: string;
  /** Exact Amount placed on the Payment (RLUSD issued amount or XRP drops string). */
  amount: PayFeeAmount;
  invoiceId: string;
  /** Fee USD as quoted for the platform-fee memo (from calcPlatformFee). */
  feeUsd: number;
  /** Settlement asset symbol for memos: RLUSD | XRP */
  assetSymbol: string;
  /** Seller wallet written into the urn:ursadefi:fee memo (informational). */
  wallet: string;
  /** Signing Account; empty string for Xaman payloads that fill it on sign. */
  account?: string;
  /** Memo timestamp; defaults to now inside buildFeeMemo. */
  at?: Date;
}

/** XRPL Payment txjson shape returned by the builder (Amount may be issued or drops). */
export interface PayFeeTxJson {
  TransactionType: 'Payment';
  Account: string;
  Destination: string;
  Amount: PayFeeAmount;
  Memos: Array<{
    Memo: {
      MemoType: string;
      MemoData: string;
      MemoFormat?: string;
    };
  }>;
}

/**
 * Build the dual-memo platform-fee Payment txjson.
 * Memo 1: `platform-fee` (invoiceId / feeUsd / asset) — used by resolve-fee verifyLedgerTx.
 * Memo 2: `urn:ursadefi:fee` — credit-tracker receipt (buildFeeMemo).
 */
export function buildPayFeeTxJson(input: BuildPayFeeTxJsonInput): PayFeeTxJson {
  const assetSymbol = String(input.assetSymbol || 'RLUSD');
  const invoiceId = String(input.invoiceId);
  const feeMemo = buildFeeMemo({
    invoiceId,
    wallet: String(input.wallet || ''),
    amount: input.amount,
    currency: assetSymbol,
    at: input.at,
  });
  return {
    TransactionType: 'Payment',
    Account: input.account ?? '',
    Destination: String(input.destination),
    Amount: input.amount,
    Memos: [
      {
        Memo: {
          MemoType: toMemoHex('platform-fee'),
          MemoData: toMemoHex(
            JSON.stringify({
              invoiceId,
              feeUsd: input.feeUsd,
              asset: assetSymbol,
            })
          ),
        },
      },
      feeMemo,
    ],
  };
}
