import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER, USDC_CURRENCY_HEX, USDC_ISSUER } from '../stablecoins';
import { XRP_TOLERANCE } from './pay-math';

/**
 * Payment verification (SuperGrok PR #14 C1).
 * Step 1 (Xaman): only used to learn the txid of a signed payload. dispatched_result and
 *   request_json are NOT trusted.
 * Step 2 (XRPL): the validated ledger transaction is the source of truth. Amount checks use
 *   meta.delivered_amount, never Amount (partial-payment safe).
 */
export interface XamanPayloadLike {
  meta?: { signed?: boolean; resolved?: boolean; expired?: boolean; cancelled?: boolean };
  response?: { txid?: string | null };
}

export type XamanStep = { ok: true; txid: string } | { ok: false; reason: string; pending?: boolean };

export function txidFromPayload(p: XamanPayloadLike): XamanStep {
  if (!p?.meta?.signed) {
    if (p?.meta?.expired) return { ok: false, reason: 'expired' };
    if (p?.meta?.resolved || p?.meta?.cancelled) return { ok: false, reason: 'declined' };
    return { ok: false, reason: 'not signed', pending: true };
  }
  const txid = String(p?.response?.txid || '');
  if (!/^[A-F0-9]{64}$/i.test(txid)) return { ok: false, reason: 'no txid' };
  return { ok: true, txid: txid.toUpperCase() };
}

export type Verdict = { ok: true; txid: string; asset: 'XRP' | 'RLUSD' | 'USDC' } | { ok: false; reason: string; pending?: boolean };

const hex = (s: string) => Buffer.from(s, 'utf8').toString('hex').toUpperCase();

function memoJson(tx: Record<string, any>, typeHex: string): any {
  for (const m of Array.isArray(tx?.Memos) ? tx.Memos : []) {
    if (String(m?.Memo?.MemoType || '').toUpperCase() !== typeHex) continue;
    try {
      return JSON.parse(Buffer.from(String(m.Memo.MemoData || ''), 'hex').toString('utf8'));
    } catch {
      return null;
    }
  }
  return null;
}

export interface LedgerExpect {
  txid: string;
  invoiceId: string;
  destination: string;
  usd: number;
  xrpUsd: number | null;
  memoType: 'ursadefi-invoice' | 'platform-fee';
}

/** Pure check of an XRPL `tx` result. Not validated yet / missing -> pending (no state change). */
export function verifyLedgerTx(r: Record<string, any> | null | undefined, e: LedgerExpect): Verdict {
  if (!r || r.error) return { ok: false, reason: 'not found on ledger yet', pending: true };
  if (r.validated !== true) return { ok: false, reason: 'not validated yet', pending: true };
  const tx = (r.tx_json && typeof r.tx_json === 'object' ? { ...r, ...r.tx_json } : r) as Record<string, any>;
  const meta = (r.meta || r.metaData) as Record<string, any> | undefined;
  const hash = String(r.hash || tx.hash || '').toUpperCase();
  if (hash && hash !== e.txid.toUpperCase()) return { ok: false, reason: 'hash mismatch' };
  if (!meta || meta.TransactionResult !== 'tesSUCCESS') return { ok: false, reason: `ledger result ${meta?.TransactionResult || 'missing'}` };
  if (tx.TransactionType !== 'Payment') return { ok: false, reason: 'not a payment' };
  if (tx.Destination !== e.destination) return { ok: false, reason: 'wrong destination' };
  const memo = memoJson(tx, hex(e.memoType));
  if (!memo || String(memo.invoiceId) !== e.invoiceId) return { ok: false, reason: 'wrong invoice' };

  const d = meta.delivered_amount;
  if (d === undefined || d === null || d === 'unavailable') return { ok: false, reason: 'delivered amount unavailable' };
  if (typeof d === 'string') {
    // XRP delivered_amount must be an integer drops string; "unavailable" or anything else is rejected.
    if (!/^[0-9]{1,17}$/.test(d)) return { ok: false, reason: 'delivered amount not a valid XRP amount' };
    const xrp = Number(d) / 1e6;
    if (!e.xrpUsd || !(e.xrpUsd > 0)) return { ok: false, reason: 'no XRP price', pending: true };
    const expected = e.usd / e.xrpUsd;
    if (!(xrp > 0) || Math.abs(xrp - expected) / expected > XRP_TOLERANCE) return { ok: false, reason: 'wrong delivered amount' };
    return { ok: true, txid: e.txid.toUpperCase(), asset: 'XRP' };
  }
  if (typeof d !== 'object' || Array.isArray(d) || typeof d.value !== 'string' || typeof d.currency !== 'string' || typeof d.issuer !== 'string') {
    return { ok: false, reason: 'delivered amount not a valid amount' };
  }
  const cur = String(d?.currency || '').toUpperCase();
  const iss = String(d?.issuer || '');
  const asset =
    cur === RLUSD_CURRENCY_HEX && iss === RLUSD_ISSUER ? 'RLUSD' : cur === USDC_CURRENCY_HEX && iss === USDC_ISSUER ? 'USDC' : null;
  if (!asset) return { ok: false, reason: 'wrong currency or issuer' };
  const value = Number(d?.value);
  if (!Number.isFinite(value) || Math.round(value * 100) !== Math.round(e.usd * 100)) {
    return { ok: false, reason: 'wrong delivered amount' };
  }
  return { ok: true, txid: e.txid.toUpperCase(), asset };
}

/** Does this verdict need a live XRP price? (delivered in drops) */
export const deliveredIsXrp = (r: Record<string, any> | null | undefined) => typeof (r?.meta || r?.metaData)?.delivered_amount === 'string';
