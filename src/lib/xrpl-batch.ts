import { RLUSD_CURRENCY_HEX } from './stablecoins';
import { effectiveRlusdIssuer, hex, isDestinationTag, ledgerCloseMs, memoJson } from './dal/verify-payload';
import { toCents } from './money';

export const TF_ALL_OR_NOTHING = 0x00010000; // 65536
export const TF_INNER_BATCH_TXN = 0x40000000; // 1073741824
export const TF_PARTIAL_PAYMENT = 0x00020000; // 131072

export type XrplAmount = string | { currency: string; issuer: string; value: string };

export interface BatchSplitInput {
  account?: string;
  invoiceId: string;
  sellerDestination: string;
  destinationTag?: number | null;
  feeDestination: string;
  subtotalAmount: XrplAmount;
  feeAmount: XrplAmount;
  subtotalUsd: number;
  feeUsd: number;
  assetSymbol: 'RLUSD' | 'XRP';
}

export interface BatchSplitTxJson {
  TransactionType: 'Batch';
  Account: string;
  Flags: number;
  RawTransactions: Array<{
    RawTransaction: {
      TransactionType: 'Payment';
      Account: string;
      Destination: string;
      DestinationTag?: number;
      Amount: XrplAmount;
      Fee: '0';
      Flags: number;
      SigningPubKey: '';
      Memos: Array<{ Memo: { MemoType: string; MemoData: string } }>;
    };
  }>;
}

/**
 * Build an XLS-56 ALLORNOTHING Batch transaction splitting a single buyer approval into:
 *   1. Principal subtotal -> sellerDestination (`ursadefi-invoice` memo)
 *   2. Platform fee -> feeDestination (`platform-fee` memo)
 */
export function buildAtomicSplitBatchTx(input: BatchSplitInput): BatchSplitTxJson {
  const account = String(input.account ?? '');
  const principalMemo = {
    invoiceId: input.invoiceId,
    asset: input.assetSymbol,
    amount: input.subtotalUsd,
    leg: 'principal',
  };
  const feeMemo = {
    invoiceId: input.invoiceId,
    asset: input.assetSymbol,
    feeUsd: input.feeUsd,
    leg: 'fee',
  };

  return {
    TransactionType: 'Batch',
    Account: account,
    Flags: TF_ALL_OR_NOTHING,
    RawTransactions: [
      {
        RawTransaction: {
          TransactionType: 'Payment',
          Account: account,
          Destination: input.sellerDestination,
          ...(isDestinationTag(input.destinationTag) ? { DestinationTag: input.destinationTag } : {}),
          Amount: input.subtotalAmount,
          Fee: '0',
          Flags: TF_INNER_BATCH_TXN,
          SigningPubKey: '',
          Memos: [
            {
              Memo: {
                MemoType: hex('ursadefi-invoice'),
                MemoData: hex(JSON.stringify(principalMemo)),
              },
            },
          ],
        },
      },
      {
        RawTransaction: {
          TransactionType: 'Payment',
          Account: account,
          Destination: input.feeDestination,
          Amount: input.feeAmount,
          Fee: '0',
          Flags: TF_INNER_BATCH_TXN,
          SigningPubKey: '',
          Memos: [
            {
              Memo: {
                MemoType: hex('platform-fee'),
                MemoData: hex(JSON.stringify(feeMemo)),
              },
            },
          ],
        },
      },
    ],
  };
}

export interface BatchVerifyExpect {
  txid: string;
  invoiceId: string;
  sellerDestination: string;
  feeDestination: string;
  subtotalUsd: number;
  feeUsd: number;
  asset?: 'RLUSD' | 'XRP';
  minSubtotalDrops?: number;
  minFeeDrops?: number;
  destinationTag?: number | null;
}

export type BatchVerdict =
  | { ok: true; txid: string; asset: 'RLUSD' | 'XRP'; closeMs: number | null }
  | { ok: false; reason: string; pending?: boolean };

function checkInnerAmount(
  amt: unknown,
  wantUsd: number,
  asset?: 'RLUSD' | 'XRP',
  minDrops?: number,
): { ok: true; asset: 'RLUSD' | 'XRP' } | { ok: false; reason: string } {
  if (asset === 'XRP') {
    if (typeof amt !== 'string' || !/^[0-9]{1,17}$/.test(amt)) {
      return { ok: false, reason: 'inner XRP amount invalid' };
    }
    const min = Number(minDrops);
    if (!Number.isInteger(min) || min <= 0) return { ok: false, reason: 'missing XRP quote' };
    if (BigInt(amt) < BigInt(min)) return { ok: false, reason: 'underpaid XRP leg' };
    return { ok: true, asset: 'XRP' };
  }
  if (typeof amt !== 'object' || amt === null || Array.isArray(amt)) {
    return { ok: false, reason: 'inner issued amount invalid' };
  }
  const a = amt as { currency?: unknown; issuer?: unknown; value?: unknown };
  const cur = String(a.currency || '').toUpperCase();
  const iss = String(a.issuer || '');
  if (cur !== RLUSD_CURRENCY_HEX || iss !== effectiveRlusdIssuer()) {
    return { ok: false, reason: 'wrong currency or issuer in batch leg' };
  }
  const got = toCents(a.value);
  const want = toCents(Math.round(wantUsd * 100) / 100);
  if (got === null || want === null || got !== want) {
    return { ok: false, reason: 'wrong inner leg amount' };
  }
  return { ok: true, asset: 'RLUSD' };
}

/**
 * Pure verification of a validated XRPL XLS-56 `Batch` transaction containing
 * an atomic principal + platform-fee split (`tfAllOrNothing` + `tesSUCCESS`).
 */
export function verifyBatchSplitTx(
  r: Record<string, any> | null | undefined,
  e: BatchVerifyExpect,
): BatchVerdict {
  if (!r || r.error) return { ok: false, reason: 'not found on ledger yet', pending: true };
  if (r.validated !== true) return { ok: false, reason: 'not validated yet', pending: true };

  const tx = (r.tx_json && typeof r.tx_json === 'object' ? { ...r, ...r.tx_json } : r) as Record<string, any>;
  const meta = (r.meta || r.metaData) as Record<string, any> | undefined;
  const hash = String(r.hash || tx.hash || '').toUpperCase();
  if (hash && hash !== e.txid.toUpperCase()) return { ok: false, reason: 'hash mismatch' };
  if (!meta || meta.TransactionResult !== 'tesSUCCESS') {
    return { ok: false, reason: `ledger result ${meta?.TransactionResult || 'missing'}` };
  }
  if (tx.TransactionType !== 'Batch') return { ok: false, reason: 'not a batch transaction' };

  const outerFlags = Number(tx.Flags ?? 0);
  if ((outerFlags & TF_ALL_OR_NOTHING) === 0) {
    return { ok: false, reason: 'batch is not ALLORNOTHING' };
  }

  const raw = Array.isArray(tx.RawTransactions) ? tx.RawTransactions : [];
  if (raw.length !== 2) return { ok: false, reason: 'expected 2 inner transactions' };

  const inners = raw.map((item: any) => item?.RawTransaction ?? item?.Transaction ?? item).filter(Boolean);
  if (inners.length !== 2) return { ok: false, reason: 'malformed inner transactions' };

  for (const inner of inners) {
    if (inner.TransactionType !== 'Payment') return { ok: false, reason: 'inner tx is not a Payment' };
    const f = Number(inner.Flags ?? 0);
    if ((f & TF_INNER_BATCH_TXN) === 0) return { ok: false, reason: 'missing tfInnerBatchTxn flag' };
    if ((f & TF_PARTIAL_PAYMENT) !== 0) return { ok: false, reason: 'partial payment not allowed in batch' };
  }

  const [leg1, leg2] = inners;
  if (leg1.Destination !== e.sellerDestination) return { ok: false, reason: 'wrong seller destination' };
  if (leg2.Destination !== e.feeDestination) return { ok: false, reason: 'wrong fee destination' };

  const m1 = memoJson(leg1, hex('ursadefi-invoice'));
  const tagMatch = isDestinationTag(e.destinationTag) && leg1.DestinationTag === e.destinationTag;
  if ((!m1 || String(m1.invoiceId) !== e.invoiceId) && !tagMatch) {
    return { ok: false, reason: 'wrong principal invoice memo' };
  }
  const m2 = memoJson(leg2, hex('platform-fee'));
  if (!m2 || String(m2.invoiceId) !== e.invoiceId) {
    return { ok: false, reason: 'wrong fee invoice memo' };
  }

  const c1 = checkInnerAmount(leg1.Amount, e.subtotalUsd, e.asset, e.minSubtotalDrops);
  if (!c1.ok) return c1;
  const c2 = checkInnerAmount(leg2.Amount, e.feeUsd, e.asset, e.minFeeDrops);
  if (!c2.ok) return c2;
  if (c1.asset !== c2.asset) return { ok: false, reason: 'mismatched leg assets' };

  return {
    ok: true,
    txid: e.txid.toUpperCase(),
    asset: c1.asset,
    closeMs: ledgerCloseMs(r),
  };
}
