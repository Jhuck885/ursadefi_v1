import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER, USDC_CURRENCY_HEX, USDC_ISSUER } from '../stablecoins';
import { XRP_TOLERANCE } from './pay-math';

/** Minimal shape of a Xaman payload GET result (server-side, read with the API secret). */
export interface XamanPayloadLike {
  meta?: { signed?: boolean; resolved?: boolean; expired?: boolean };
  response?: { txid?: string | null; dispatched_result?: string | null; account?: string | null };
  payload?: { request_json?: Record<string, any> | null; tx_type?: string };
}

export type Verdict = { ok: true; txid: string; asset: 'XRP' | 'RLUSD' | 'USDC' } | { ok: false; reason: string; pending?: boolean };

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
const hex = (s: string) => Buffer.from(s, 'utf8').toString('hex').toUpperCase();
const near = (a: number, b: number) => Math.abs(a - b) <= 0.005;

/**
 * Checks a payload is a successfully submitted Payment to `destination` of `usd` (stablecoin)
 * or the XRP equivalent at `xrpUsd` (within XRP_TOLERANCE), tagged for `invoiceId`.
 */
export function verifyPaymentPayload(
  p: XamanPayloadLike,
  opts: { invoiceId: string; destination: string; usd: number; xrpUsd: number | null; memoType: 'ursadefi-invoice' | 'platform-fee' },
): Verdict {
  if (p?.meta?.expired && !p?.meta?.signed) return { ok: false, reason: 'expired' };
  if (!p?.meta?.signed) return { ok: false, reason: 'not signed', pending: !p?.meta?.resolved };
  const dr = String(p?.response?.dispatched_result || '');
  if (dr !== 'tesSUCCESS') return { ok: false, reason: `not successful (${dr || 'no result'})` };
  const txid = String(p?.response?.txid || '');
  if (!/^[A-F0-9]{64}$/i.test(txid)) return { ok: false, reason: 'no txid' };
  const tx = p?.payload?.request_json || {};
  if (tx.TransactionType !== 'Payment') return { ok: false, reason: 'not a payment' };
  if (tx.Destination !== opts.destination) return { ok: false, reason: 'wrong destination' };
  const memo = memoJson(tx, hex(opts.memoType));
  if (!memo || String(memo.invoiceId) !== opts.invoiceId) return { ok: false, reason: 'wrong invoice' };

  const amt = tx.Amount;
  if (typeof amt === 'string') {
    const xrp = Number(amt) / 1e6;
    if (!opts.xrpUsd || !(opts.xrpUsd > 0)) return { ok: false, reason: 'no XRP price', pending: true };
    const expected = opts.usd / opts.xrpUsd;
    if (!(xrp > 0) || Math.abs(xrp - expected) / expected > XRP_TOLERANCE) return { ok: false, reason: 'wrong amount' };
    return { ok: true, txid, asset: 'XRP' };
  }
  const cur = String(amt?.currency || '').toUpperCase();
  const iss = String(amt?.issuer || '');
  const asset =
    cur === RLUSD_CURRENCY_HEX && iss === RLUSD_ISSUER ? 'RLUSD' : cur === USDC_CURRENCY_HEX && iss === USDC_ISSUER ? 'USDC' : null;
  if (!asset) return { ok: false, reason: 'wrong currency' };
  if (!near(Number(amt?.value), opts.usd)) return { ok: false, reason: 'wrong amount' };
  return { ok: true, txid, asset };
}
