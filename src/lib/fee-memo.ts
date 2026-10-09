/**
 * Platform fee memo — on-chain record attached to every platform fee Payment.
 *
 * When a creator pays the 0.15% (min $0.25) platform fee via Xaman, the
 * Payment carries one XRPL memo built here. It is a public, verifiable
 * receipt per wallet for the future crypto credit tracker. It is NOT used
 * for enforcement — it is proof of what happened.
 *
 * XRPL memo format (all three fields are hex of UTF-8, uppercase):
 *   MemoType   = hex("urn:ursadefi:fee")
 *   MemoFormat = hex("application/json")
 *   MemoData   = hex(JSON.stringify(PlatformFeeMemoData))
 *
 * See docs/fee-memo.md for field definitions and how to decode.
 *
 * Pure module: no network, no env, no Node-only APIs (works in tests,
 * route handlers and the browser).
 */

export const FEE_MEMO_TYPE = 'urn:ursadefi:fee';
export const FEE_MEMO_FORMAT = 'application/json';
export const FEE_MEMO_KIND = 'platform_fee' as const;

/** XRPL caps the serialized Memos field at 1 KB per transaction. */
export const XRPL_MEMOS_MAX_BYTES = 1024;

export interface PlatformFeeMemoData {
  /** Invoice ID, e.g. "INV-1759871234567" */
  invoice_id: string;
  /**
   * Creator's XRPL classic address as known to the app (invoice.user_id) when
   * the fee payload was built. Informational only: it is app-supplied, not
   * derived from the signature. The transaction's signing `Account` is the
   * authoritative payer (see resolveFeePayer).
   */
  wallet: string;
  /** Fee amount exactly as sent on ledger, decimal string, in fee_currency units */
  fee_amount: string;
  /** Currency the fee Payment actually settles in: RLUSD | USDC | XRP */
  fee_currency: string;
  /** ISO 8601 UTC time the fee payload was built (not ledger close time) */
  timestamp: string;
  type: typeof FEE_MEMO_KIND;
}

export interface XrplMemo {
  Memo: {
    MemoType: string;
    MemoData: string;
    MemoFormat: string;
  };
}

/** Uppercase hex of a UTF-8 string (XRPL memo convention). */
export function toMemoHex(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out.toUpperCase();
}

/** Decode a hex memo field back to its UTF-8 string. */
export function fromMemoHex(hex: string): string {
  if (hex.length % 2 !== 0 || /[^0-9a-fA-F]/.test(hex)) {
    throw new Error('Invalid memo hex');
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Decimal string of an XRPL Payment Amount, in the asset's own units.
 * - XRP: Amount is a drops string → exact decimal XRP (no float math).
 * - Issued (RLUSD/USDC): Amount.value is already the decimal string.
 */
export function xrplAmountToDecimal(
  amount: string | { value: string }
): string {
  if (typeof amount === 'string') {
    if (!/^\d+$/.test(amount)) throw new Error(`Invalid drops amount: ${amount}`);
    const drops = amount.replace(/^0+(?=\d)/, '').padStart(7, '0');
    const whole = drops.slice(0, -6);
    const frac = drops.slice(-6).replace(/0+$/, '');
    return frac ? `${whole}.${frac}` : whole;
  }
  return String(amount.value);
}

export interface BuildFeeMemoInput {
  invoiceId: string;
  wallet: string;
  /** The exact Amount placed in the fee Payment txjson */
  amount: string | { value: string };
  /** Settlement asset symbol of that Payment (RLUSD | USDC | XRP) */
  currency: string;
  /** Defaults to now */
  at?: Date;
}

export function buildFeeMemoData(input: BuildFeeMemoInput): PlatformFeeMemoData {
  return {
    invoice_id: String(input.invoiceId),
    wallet: String(input.wallet || ''),
    fee_amount: xrplAmountToDecimal(input.amount),
    fee_currency: String(input.currency).toUpperCase(),
    timestamp: (input.at ?? new Date()).toISOString(),
    type: FEE_MEMO_KIND,
  };
}

/** Build the hex-encoded XRPL memo for a platform fee Payment. */
export function buildFeeMemo(input: BuildFeeMemoInput): XrplMemo {
  const data = buildFeeMemoData(input);
  return {
    Memo: {
      MemoType: toMemoHex(FEE_MEMO_TYPE),
      MemoData: toMemoHex(JSON.stringify(data)),
      MemoFormat: toMemoHex(FEE_MEMO_FORMAT),
    },
  };
}

/**
 * Decode a platform fee memo (e.g. from a validated tx). Returns null if the
 * memo is missing or is not a `urn:ursadefi:fee` / `platform_fee` memo.
 * Throws if a fee memo's hex or JSON is malformed.
 *
 * The decoded `wallet` field is unauthenticated: it is written by the app
 * (invoice.user_id), not taken from the signature, and the ledger does not
 * check it. Do not use it to attribute the payment; the transaction's signing
 * `Account` is the payer. Use resolveFeePayer(tx) for attribution.
 */
export function decodeFeeMemo(
  memo: Partial<XrplMemo['Memo']> | undefined | null
): PlatformFeeMemoData | null {
  if (!memo?.MemoType || !memo.MemoData) return null;
  if (fromMemoHex(memo.MemoType) !== FEE_MEMO_TYPE) return null;
  const parsed = JSON.parse(fromMemoHex(memo.MemoData));
  return parsed?.type === FEE_MEMO_KIND ? (parsed as PlatformFeeMemoData) : null;
}

/** Approximate on-ledger byte size of one memo's fields (hex → raw bytes). */
export function memoByteSize(memo: XrplMemo): number {
  const m = memo.Memo;
  return (m.MemoType.length + m.MemoData.length + m.MemoFormat.length) / 2;
}

/** Minimal shape of an XRPL Payment transaction needed to resolve the fee payer. */
export interface FeePaymentTxLike {
  /** Signing account of the transaction (authoritative payer). */
  Account: string;
  Memos?: Array<{ Memo?: Partial<XrplMemo['Memo']> | null } | null> | null;
}

export interface FeePayerResolution {
  /** Always tx.Account, the account that signed the Payment. */
  payer: string;
  /** The memo's `wallet` field (informational), or null if there is no fee memo. */
  memoWallet: string | null;
  /** True when a fee memo is present and its non-empty `wallet` differs from tx.Account. */
  mismatch: boolean;
  /** Decoded fee memo, or null if the tx carries no valid urn:ursadefi:fee memo. */
  memo: PlatformFeeMemoData | null;
}

/**
 * Resolve who paid a platform fee from an XRPL Payment transaction.
 *
 * The payer is always the transaction's signing `Account`; the memo's
 * `wallet` field is never used for attribution. If the memo's `wallet` is set
 * and differs from `Account`, `mismatch` is true so the credit tracker can
 * flag the record. Memos that are missing, not fee memos, or malformed (bad
 * hex or JSON) are skipped; the first valid fee memo is used.
 */
export function resolveFeePayer(tx: FeePaymentTxLike): FeePayerResolution {
  const payer = String(tx.Account);
  let memo: PlatformFeeMemoData | null = null;
  for (const entry of tx.Memos ?? []) {
    try {
      memo = decodeFeeMemo(entry?.Memo);
    } catch {
      memo = null;
    }
    if (memo) break;
  }
  const memoWallet = memo ? String(memo.wallet ?? '') : null;
  return {
    payer,
    memoWallet,
    mismatch: memoWallet !== null && memoWallet !== '' && memoWallet !== payer,
    memo,
  };
}
