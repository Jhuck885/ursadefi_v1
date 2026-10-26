import 'server-only';
import { serverXrplNetwork } from './xrpl-network';

/**
 * Look up a transaction on the XRP Ledger (`tx` method, JSON-RPC over https) on the node
 * configured in xrpl-network.ts. Returns the `result` object, or null on any failure
 * (callers treat null as "not verifiable yet" and change nothing).
 */
export async function fetchLedgerTx(txid: string, fetchImpl: typeof fetch = fetch): Promise<Record<string, any> | null> {
  if (!/^[A-F0-9]{64}$/i.test(txid)) return null;
  try {
    const res = await fetchImpl(serverXrplNetwork().rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'tx', params: [{ transaction: txid, binary: false, api_version: 1 }] }),
      signal: AbortSignal.timeout(6000),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { result?: Record<string, any> };
    return j?.result ?? null;
  } catch {
    return null;
  }
}

/**
 * Recent VALIDATED Payments to `account` carrying `destinationTag` (account_tx, newest first,
 * up to `limit` txs). Each item is shaped like a `tx` result so verifyLedgerTx can check it.
 * Returns null on any RPC failure.
 */
export async function fetchTaggedPayments(
  account: string,
  destinationTag: number,
  limit = 200,
  notBeforeMs: number | null = null,
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, any>[] | null> {
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(account)) return null;
  try {
    const res = await fetchImpl(serverXrplNetwork().rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        method: 'account_tx',
        params: [{ account, ledger_index_min: -1, ledger_index_max: -1, limit, forward: false, binary: false, api_version: 1 }],
      }),
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { result?: { transactions?: any[] } };
    const txs = j?.result?.transactions;
    if (!Array.isArray(txs)) return null;
    return txs
      .filter((t) => t?.validated === true && t?.tx?.TransactionType === 'Payment' && t.tx.Destination === account && t.tx.DestinationTag === destinationTag)
      .map((t) => ({ ...t.tx, hash: t.tx.hash, meta: t.meta, validated: true, close_time_iso: t.close_time_iso ?? t.tx.close_time_iso }))
      .filter((t) => {
        if (notBeforeMs === null) return true;
        const at = typeof t.close_time_iso === 'string' ? Date.parse(t.close_time_iso) : typeof t.date === 'number' ? (t.date + 946684800) * 1000 : NaN;
        return Number.isFinite(at) && at >= notBeforeMs; // unknown time: dropped (fail closed)
      });
  } catch {
    return null;
  }
}

/**
 * Recent VALIDATED Payments sent by `account` to `destination` (account_tx of the sender, newest
 * first, up to `limit` txs, not before `notBeforeMs`). Shaped like `tx` results for verifyLedgerTx.
 * Returns null on any RPC failure.
 */
export async function fetchSentPayments(
  account: string,
  destination: string,
  limit = 200,
  notBeforeMs: number | null = null,
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, any>[] | null> {
  const R = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
  if (!R.test(account) || !R.test(destination)) return null;
  try {
    const res = await fetchImpl(serverXrplNetwork().rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        method: 'account_tx',
        params: [{ account, ledger_index_min: -1, ledger_index_max: -1, limit, forward: false, binary: false, api_version: 1 }],
      }),
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { result?: { transactions?: any[] } };
    const txs = j?.result?.transactions;
    if (!Array.isArray(txs)) return null;
    return txs
      .filter((t) => t?.validated === true && t?.tx?.TransactionType === 'Payment' && t.tx.Account === account && t.tx.Destination === destination)
      .map((t) => ({ ...t.tx, hash: t.tx.hash, meta: t.meta, validated: true, close_time_iso: t.close_time_iso ?? t.tx.close_time_iso }))
      .filter((t) => {
        if (notBeforeMs === null) return true;
        const at = typeof t.close_time_iso === 'string' ? Date.parse(t.close_time_iso) : typeof t.date === 'number' ? (t.date + 946684800) * 1000 : NaN;
        return !Number.isFinite(at) || at >= notBeforeMs; // unknown time: kept (this scan only blocks a second fee)
      });
  } catch {
    return null;
  }
}
