import { createHash } from 'crypto';
import { decodeFeeQuote, FEE_PAYLOAD_EXPIRE_MIN, type FeeAsset } from './fee-quote';
import { creationFloorMs, hex, memoJson, verifyLedgerTx } from './dal/verify-payload';

/**
 * One live platform-fee request per invoice.
 *
 * Every fee payload gets a Xaman custom_meta.identifier derived from the invoice id, a
 * 10-minute time slot and a small counter. Xaman keeps identifiers unique per app, so two
 * concurrent requests can't both create a payload under the same identifier; before creating,
 * pay-fee looks the recent identifiers up and returns the open payload instead of a new one.
 * The payer's validated ledger history is checked too, so a fee that was signed but never
 * recorded is recorded (RLUSD) or blocks a second request (anything else).
 */
export const FEE_SLOT_MS = FEE_PAYLOAD_EXPIRE_MIN * 60_000;
/** Slots looked up: the current one and two before it (covers every live payload). */
export const FEE_SLOTS_BACK = 3;
/** New payloads allowed per invoice per slot (each needs the previous one dead or cancelled). */
export const FEE_PAYLOADS_PER_SLOT = 3;

/** Xaman identifier (max 40 chars) for invoice / slot / counter. */
export function feeIdentifier(invoiceId: string, slot: number, n: number): string {
  const h = createHash('sha256').update(String(invoiceId)).digest('hex').slice(0, 16);
  return `fee-${h}-${slot}-${n}`;
}

export type FeePayloadState = 'live' | 'signed' | 'dead';

/** signed: may already be on the ledger; live: can still be opened or signed; dead: can't. */
export function feePayloadState(p: any, nowMs: number): FeePayloadState {
  const m = p?.meta ?? {};
  if (m.signed) return 'signed';
  if (m.resolved || m.cancelled || m.expired) return 'dead';
  const exp = Date.parse(String(p?.payload?.expires_at ?? ''));
  if (Number.isFinite(exp) && exp <= nowMs) return 'dead';
  return 'live';
}

export interface XummPayloadApi {
  get(id: string, returnErrors?: boolean): Promise<any>;
  cancel(uuid: string): Promise<any>;
}

export interface OpenFeePayload {
  uuid: string;
  state: 'live' | 'signed';
  asset: FeeAsset;
  payload: any;
}

/** The SDK's error for Xaman's documented "not found" response ({ error: { code: 404 } }). */
const XAMAN_NOT_FOUND = /^Error code 404\b/;

/**
 * Fee payload by identifier, or null only when Xaman says it doesn't exist. Every other failure
 * (network, auth, rate limit, unexpected response) throws, so callers never mistake an error
 * for a free identifier.
 */
export async function getFeePayloadOrNull(xumm: XummPayloadApi, identifier: string): Promise<any | null> {
  let p: any;
  try {
    p = await xumm.get(`ci/${identifier}`, true);
  } catch (e: any) {
    if (XAMAN_NOT_FOUND.test(String(e?.message ?? ''))) return null;
    throw e;
  }
  if (!p?.meta?.uuid) throw new Error('Unexpected Xaman payload lookup response');
  return p;
}

/**
 * Most relevant recent fee payload for this invoice (signed beats live), plus the next unused
 * counter in the current slot. Payloads whose identifier or server quote don't match are ignored.
 * Throws if any lookup fails for a reason other than not-found.
 */
export async function findFeePayload(
  xumm: XummPayloadApi,
  invoiceId: string,
  nowMs: number,
): Promise<{ open: OpenFeePayload | null; nextFree: number; slot: number }> {
  const slot = Math.floor(nowMs / FEE_SLOT_MS);
  let open: OpenFeePayload | null = null;
  let nextFree = 0;
  for (let s = slot; s > slot - FEE_SLOTS_BACK; s--) {
    for (let n = 0; n < FEE_PAYLOADS_PER_SLOT; n++) {
      const id = feeIdentifier(invoiceId, s, n);
      const p = await getFeePayloadOrNull(xumm, id); // throws on any error but not-found
      if (!p) break; // counters are used in order: nothing after a gap
      if (s === slot) nextFree = n + 1;
      if (p.custom_meta?.identifier !== id) continue;
      const q = decodeFeeQuote(p.custom_meta?.blob, invoiceId);
      if (!q) continue;
      const st = feePayloadState(p, nowMs);
      if (st === 'dead') continue;
      if (!open || (st === 'signed' && open.state !== 'signed')) open = { uuid: String(p.meta.uuid), state: st, asset: q.asset, payload: p };
    }
  }
  return { open, nextFree, slot };
}

/** Cancel an open payload. true only if Xaman confirms it can no longer be signed. */
export async function cancelFeePayload(xumm: XummPayloadApi, uuid: string): Promise<boolean> {
  try {
    const r = await xumm.cancel(uuid);
    return r?.result?.cancelled === true || r?.result?.reason === 'ALREADY_EXPIRED' || r?.result?.reason === 'ALREADY_CANCELLED';
  } catch {
    return false;
  }
}

export type LedgerFeeCheck =
  | { kind: 'none' }
  | { kind: 'unavailable' }
  /** A validated payment that passes resolve-fee's RLUSD rule: safe to record. */
  | { kind: 'recordable'; txid: string }
  /** A successful platform-fee payment for this invoice that can't be recorded here. */
  | { kind: 'found'; txid: string };

/**
 * Look for a platform fee for this invoice that already reached the fee receiver from `payer`
 * (since the invoice was created). Never creates or changes anything.
 */
export async function findLedgerFee(
  fetchSentPayments: (account: string, destination: string, limit: number, notBeforeMs: number | null) => Promise<Record<string, any>[] | null>,
  o: { payer: string; receiver: string; invoiceId: string; feeCents: number; createdAt: unknown },
): Promise<LedgerFeeCheck> {
  const txs = await fetchSentPayments(o.payer, o.receiver, 200, creationFloorMs(o.createdAt));
  if (txs === null) return { kind: 'unavailable' };
  let found: string | null = null;
  for (const t of txs) {
    const memo = memoJson(t, hex('platform-fee'));
    if (!memo || String(memo.invoiceId) !== o.invoiceId) continue;
    if (t?.meta?.TransactionResult !== 'tesSUCCESS') continue;
    const txid = String(t.hash || '').toUpperCase();
    const v = verifyLedgerTx(t, { txid, invoiceId: o.invoiceId, destination: o.receiver, usd: o.feeCents / 100, xrpUsd: null, memoType: 'platform-fee', asset: 'RLUSD' });
    if (v.ok) return { kind: 'recordable', txid: v.txid };
    found ??= txid;
  }
  return found ? { kind: 'found', txid: found } : { kind: 'none' };
}
