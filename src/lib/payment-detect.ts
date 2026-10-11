import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER } from './stablecoins';

export type DetectAsset = 'XRP' | 'RLUSD';
export type DetectMatch = { hash: string; amount: number; assetId: DetectAsset; from: string; date: string };

/**
 * What a Payment actually DELIVERED, from meta.delivered_amount only (never tx.Amount, which a
 * tfPartialPayment can inflate). XRP: integer drops string. RLUSD: mainnet currency + issuer.
 * Anything else (USDC, other issuers, 'unavailable', malformed) -> null.
 */
export function deliveredValue(t: Record<string, any>): { assetId: DetectAsset; value: number } | null {
  const d = (t?.meta || t?.metaData)?.delivered_amount;
  if (typeof d === 'string') return /^[0-9]{1,17}$/.test(d) ? { assetId: 'XRP', value: Number(d) / 1e6 } : null;
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  if (typeof d.value !== 'string' || String(d.currency).toUpperCase() !== RLUSD_CURRENCY_HEX || d.issuer !== RLUSD_ISSUER) return null;
  const v = Number(d.value);
  return Number.isFinite(v) && v > 0 ? { assetId: 'RLUSD', value: v } : null;
}

/** Validated, tesSUCCESS Payments to `receiver` whose delivered amount is within [min, max]. */
export function matchInboundPayments(
  txs: Record<string, any>[],
  e: { receiver: string; asset: DetectAsset; min: number; max: number },
): DetectMatch[] {
  const out: DetectMatch[] = [];
  for (const t of txs) {
    if (t?.validated !== true) continue;
    if (t.TransactionType !== 'Payment' || t.Destination !== e.receiver) continue;
    if ((t.meta || t.metaData)?.TransactionResult !== 'tesSUCCESS') continue;
    const got = deliveredValue(t);
    if (!got || got.assetId !== e.asset) continue;
    if (got.value < e.min || got.value > e.max) continue;
    out.push({
      hash: String(t.hash || ''),
      amount: got.value,
      assetId: got.assetId,
      from: String(t.Account || ''),
      date: new Date((Number(t.date) || 0) * 1000 + 946684800000).toISOString(),
    });
  }
  return out;
}
