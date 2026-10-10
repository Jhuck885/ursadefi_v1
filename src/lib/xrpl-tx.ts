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
