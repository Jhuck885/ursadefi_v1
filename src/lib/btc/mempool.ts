import 'server-only';

export type BtcPaymentCheckResult =
  | { paid: true; txid: string; confirmations: number; receivedSats: number }
  | {
      paid: false;
      pending: boolean;
      reason: string;
      txid?: string;
      confirmations?: number;
      receivedSats?: number;
      shortSats?: number;
    };

interface MempoolTx {
  txid?: string;
  status?: { confirmed?: boolean; block_height?: number };
  vout?: Array<{ scriptpubkey_address?: string; value?: number }>;
}

function basesFor(network: 'mainnet' | 'testnet'): string[] {
  return network === 'mainnet'
    ? ['https://mempool.space/api', 'https://blockstream.info/api']
    : ['https://mempool.space/testnet/api', 'https://blockstream.info/testnet/api'];
}

async function fetchJson<T>(url: string, fetchImpl: typeof fetch): Promise<T> {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function fetchAddressState(
  address: string,
  network: 'mainnet' | 'testnet',
  fetchImpl: typeof fetch,
): Promise<{ txs: MempoolTx[]; tipHeight: number }> {
  let lastErr: unknown;
  for (const base of basesFor(network)) {
    try {
      const [txs, tipHeight] = await Promise.all([
        fetchJson<MempoolTx[]>(`${base}/address/${encodeURIComponent(address)}/txs`, fetchImpl),
        fetchJson<number>(`${base}/blocks/tip/height`, fetchImpl),
      ]);
      if (Array.isArray(txs) && Number.isFinite(Number(tipHeight))) {
        return { txs, tipHeight: Number(tipHeight) };
      }
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr ?? new Error('Bitcoin explorer unavailable');
}

/**
 * Inspect Mempool.space (with Blockstream failover) for an incoming payment to `address`
 * delivering at least `requiredSats` with at least `minConfirmations`.
 */
export async function checkBtcAddressPayment(args: {
  address: string;
  network: 'mainnet' | 'testnet';
  requiredSats: number;
  minConfirmations: number;
  fetchImpl?: typeof fetch;
}): Promise<BtcPaymentCheckResult> {
  const fetchImpl = args.fetchImpl ?? fetch;
  const { txs, tipHeight } = await fetchAddressState(args.address, args.network, fetchImpl);

  let bestPending: { txid: string; confirmations: number; receivedSats: number } | null = null;
  let bestShort: { txid: string; receivedSats: number } | null = null;

  for (const tx of txs) {
    const txid = String(tx?.txid || '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(txid)) continue;
    const receivedSats = (Array.isArray(tx.vout) ? tx.vout : [])
      .filter((o) => o?.scriptpubkey_address === args.address)
      .reduce((sum, o) => sum + (Number.isFinite(Number(o?.value)) ? Number(o.value) : 0), 0);
    if (receivedSats <= 0) continue;

    const confirmed = tx?.status?.confirmed === true;
    const blockHeight = Number(tx?.status?.block_height);
    const confirmations =
      confirmed && Number.isFinite(blockHeight) && tipHeight >= blockHeight ? tipHeight - blockHeight + 1 : 0;

    if (receivedSats >= args.requiredSats) {
      if (confirmations >= args.minConfirmations) {
        return { paid: true, txid, confirmations, receivedSats };
      }
      if (!bestPending || confirmations > bestPending.confirmations) {
        bestPending = { txid, confirmations, receivedSats };
      }
    } else if (!bestShort || receivedSats > bestShort.receivedSats) {
      bestShort = { txid, receivedSats };
    }
  }

  if (bestPending) {
    return {
      paid: false,
      pending: true,
      txid: bestPending.txid,
      confirmations: bestPending.confirmations,
      receivedSats: bestPending.receivedSats,
      reason: `Payment seen on Bitcoin (${bestPending.confirmations}/${args.minConfirmations} confirmations)`,
    };
  }
  if (bestShort) {
    return {
      paid: false,
      pending: false,
      txid: bestShort.txid,
      receivedSats: bestShort.receivedSats,
      shortSats: args.requiredSats - bestShort.receivedSats,
      reason: 'underpaid',
    };
  }
  return { paid: false, pending: false, reason: 'No Bitcoin transaction found for this address yet' };
}
