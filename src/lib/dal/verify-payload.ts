import { RLUSD_CURRENCY_HEX, RLUSD_ISSUER, RLUSD_TESTNET_ISSUER, USDC_CURRENCY_HEX, USDC_ISSUER } from '../stablecoins';
import { parseXrplNetwork } from '../xrpl-network';

/**
 * Network-keyed RLUSD issuer.
 * - production (VERCEL_ENV=production) or non-testnet → always mainnet Ripple issuer
 * - testnet + non-production:
 *     URSA_TESTNET_RLUSD_ISSUER override if a valid classic address (labeled test issuer)
 *     else Ripple's official testnet RLUSD issuer (RLUSD_TESTNET_ISSUER)
 * Override is never honored on production or mainnet (same guard as before).
 */
export function effectiveRlusdIssuer(): string {
  if (typeof process !== 'undefined' && process.env.VERCEL_ENV === 'production') return RLUSD_ISSUER;
  let net: string;
  try {
    net = parseXrplNetwork(typeof process !== 'undefined' ? process.env.XRPL_NETWORK : undefined);
  } catch {
    return RLUSD_ISSUER;
  }
  if (net !== 'testnet') return RLUSD_ISSUER;
  const o = (typeof process !== 'undefined' && process.env.URSA_TESTNET_RLUSD_ISSUER || '').trim();
  if (o && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(o)) return o;
  return RLUSD_TESTNET_ISSUER;
}
import { toCents } from '../money';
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

export const hex = (s: string) => Buffer.from(s, 'utf8').toString('hex').toUpperCase();

export function memoJson(tx: Record<string, any>, typeHex: string): any {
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
  /** 0008: the invoice's DestinationTag. A tx with this tag to the destination matches like the memo. */
  destinationTag?: number | null;
  /**
   * Exchange (destination-tag) payments: underpayment is refused, overpayment is ACCEPTED.
   * The funds already landed in the creator's wallet; refusing would leave the invoice unpaid while
   * the creator holds more than is owed (any refund is between creator and client). Xaman payments
   * keep the exact checks because we set the amount on the payload.
   */
  allowOverpay?: boolean;
  /**
   * Creation floor (ms epoch) for tag-only matches: a tx whose ledger close time is before this
   * (or unknown) is refused, so an older payment that reused the tag can't settle a new invoice.
   * Memo matches are unaffected.
   */
  notBeforeMs?: number | null;
  /** Locked XRP amount (invoices.xrp_amount). Tag-path XRP: delivered >= this; price check only if absent. */
  lockedXrp?: number | null;
  /**
   * Platform fee: the one asset the server quoted for this payload. When set, any other asset
   * (including USDC) is refused. RLUSD must be the mainnet RLUSD issuer and currency code;
   * XRP must be native drops >= minDrops (the server's quote), with no price tolerance.
   */
  asset?: 'RLUSD' | 'XRP';
  /** Server-quoted XRP drops for asset XRP. */
  minDrops?: number;
}

/** Ledger close time in ms: close_time_iso, else `date` (Ripple epoch seconds). null if unknown. */
export function ledgerCloseMs(r: Record<string, any> | null | undefined): number | null {
  if (!r) return null;
  const iso = r.close_time_iso ?? r.tx_json?.close_time_iso;
  if (typeof iso === 'string') { const t = Date.parse(iso); if (Number.isFinite(t)) return t; }
  const d = r.date ?? r.tx_json?.date;
  if (typeof d === 'number' && Number.isFinite(d)) return (d + 946684800) * 1000;
  return null;
}

/** created_at minus 5 minutes (clock-skew margin), or null if created_at is unusable. */
export function creationFloorMs(createdAt: unknown): number | null {
  const t = typeof createdAt === 'string' ? Date.parse(createdAt) : NaN;
  return Number.isFinite(t) ? t - 5 * 60_000 : null;
}

/** DestinationTag range on the XRPL (UInt32), excluding 0 (0008 CHECK). */
export const isDestinationTag = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 4294967295;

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
  const memoMatch = !!memo && String(memo.invoiceId) === e.invoiceId;
  const tagMatch = isDestinationTag(e.destinationTag) && tx.DestinationTag === e.destinationTag;
  if (!memoMatch && !tagMatch) return { ok: false, reason: 'wrong invoice' };
  if (!memoMatch && typeof e.notBeforeMs === 'number') {
    const at = ledgerCloseMs(r);
    if (at === null || at < e.notBeforeMs) return { ok: false, reason: 'payment predates invoice' };
  }

  const d = meta.delivered_amount;
  if (d === undefined || d === null || d === 'unavailable') return { ok: false, reason: 'delivered amount unavailable' };
  if (e.asset) return verifyQuotedAsset(d, e);
  if (typeof d === 'string') {
    // XRP delivered_amount must be an integer drops string; "unavailable" or anything else is rejected.
    if (!/^[0-9]{1,17}$/.test(d)) return { ok: false, reason: 'delivered amount not a valid XRP amount' };
    const xrp = Number(d) / 1e6;
    const locked = Number(e.lockedXrp);
    if (e.allowOverpay && Number.isFinite(locked) && locked > 0) {
      // Tag path: compare in drops against the locked amount; no live price needed.
      return Number(d) >= Math.round(locked * 1e6)
        ? { ok: true, txid: e.txid.toUpperCase(), asset: 'XRP' }
        : { ok: false, reason: 'underpaid' };
    }
    if (!e.xrpUsd || !(e.xrpUsd > 0)) return { ok: false, reason: 'no XRP price', pending: true };
    const expected = e.usd / e.xrpUsd;
    if (!(xrp > 0)) return { ok: false, reason: 'wrong delivered amount' };
    const dev = (xrp - expected) / expected;
    // Below: price-drift tolerance only. Above: refused for Xaman payloads, accepted for exchange payers.
    if (dev < -XRP_TOLERANCE || (!e.allowOverpay && dev > XRP_TOLERANCE)) return { ok: false, reason: dev < 0 ? 'underpaid' : 'wrong delivered amount' };
    return { ok: true, txid: e.txid.toUpperCase(), asset: 'XRP' };
  }
  if (typeof d !== 'object' || Array.isArray(d) || typeof d.value !== 'string' || typeof d.currency !== 'string' || typeof d.issuer !== 'string') {
    return { ok: false, reason: 'delivered amount not a valid amount' };
  }
  const cur = String(d?.currency || '').toUpperCase();
  const iss = String(d?.issuer || '');
  const asset =
    cur === RLUSD_CURRENCY_HEX && iss === effectiveRlusdIssuer() ? 'RLUSD' : cur === USDC_CURRENCY_HEX && iss === USDC_ISSUER ? 'USDC' : null;
  if (!asset) return { ok: false, reason: 'wrong currency or issuer' };
  // Integer cents: delivered value must be exact whole cents equal to the expected amount.
  const got = toCents(d.value);
  const want = toCents(Math.round(e.usd * 100) / 100);
  if (got === null || want === null) return { ok: false, reason: 'wrong delivered amount' };
  if (got < want) return { ok: false, reason: 'underpaid' };
  if (got !== want && !e.allowOverpay) return { ok: false, reason: 'wrong delivered amount' };
  return { ok: true, txid: e.txid.toUpperCase(), asset };
}

/** Platform-fee check against the server's quote for one asset. */
function verifyQuotedAsset(d: unknown, e: LedgerExpect): Verdict {
  const txid = e.txid.toUpperCase();
  if (e.asset === 'XRP') {
    if (typeof d !== 'string') return { ok: false, reason: 'wrong currency or issuer' };
    if (!/^[0-9]{1,17}$/.test(d)) return { ok: false, reason: 'delivered amount not a valid XRP amount' };
    const min = Number(e.minDrops);
    if (!Number.isInteger(min) || min <= 0) return { ok: false, reason: 'no XRP quote' };
    return Number(d) >= min ? { ok: true, txid, asset: 'XRP' } : { ok: false, reason: 'underpaid' };
  }
  if (e.asset !== 'RLUSD') return { ok: false, reason: 'wrong currency or issuer' };
  const o = d as Record<string, unknown>;
  if (!o || typeof o !== 'object' || Array.isArray(o) || typeof o.value !== 'string' || typeof o.currency !== 'string' || typeof o.issuer !== 'string') {
    return { ok: false, reason: 'wrong currency or issuer' };
  }
  if (String(o.currency).toUpperCase() !== RLUSD_CURRENCY_HEX || o.issuer !== effectiveRlusdIssuer()) return { ok: false, reason: 'wrong currency or issuer' };
  const got = toCents(o.value);
  const want = toCents(Math.round(e.usd * 100) / 100);
  if (got === null || want === null) return { ok: false, reason: 'wrong delivered amount' };
  if (got < want) return { ok: false, reason: 'underpaid' };
  if (got !== want) return { ok: false, reason: 'wrong delivered amount' };
  return { ok: true, txid, asset: 'RLUSD' };
}

/** Does this verdict need a live XRP price? (delivered in drops) */
export const deliveredIsXrp = (r: Record<string, any> | null | undefined) => typeof (r?.meta || r?.metaData)?.delivered_amount === 'string';

// ---------------------------------------------------------------------------
// NFT mint / burn verification (server-side, before the owner may set minted / burned).
// ---------------------------------------------------------------------------
export type NftVerdict = { ok: true; txid: string; nftokenId: string } | { ok: false; reason: string; pending?: boolean };

export interface NftExpect {
  txid: string;
  kind: 'mint' | 'burn';
  /** Session wallet: must be the tx Account (minter / burner) and, for burn, the owner. */
  wallet: string;
  invoiceId: string;
  /** mint: optional NFTokenID claimed by the client; burn: the NFTokenID stored on the invoice. */
  nftokenId?: string | null;
}

const NFT_ID_RX = /^[A-F0-9]{64}$/;

/** NFTokenIDs added by a tx, from NFTokenPage nodes in meta (fallback when meta.nftoken_id is absent). */
export function mintedIdsFromMeta(meta: Record<string, any>): string[] {
  const before = new Set<string>();
  const after = new Set<string>();
  const ids = (arr: any) => (Array.isArray(arr) ? arr.map((t: any) => String(t?.NFToken?.NFTokenID || '').toUpperCase()).filter(Boolean) : []);
  for (const n of Array.isArray(meta?.AffectedNodes) ? meta.AffectedNodes : []) {
    const node = n?.CreatedNode || n?.ModifiedNode;
    if (!node || node.LedgerEntryType !== 'NFTokenPage') continue;
    ids(node.PreviousFields?.NFTokens).forEach((i: string) => before.add(i));
    ids((node.FinalFields || node.NewFields)?.NFTokens).forEach((i: string) => after.add(i));
    if (n?.ModifiedNode && !node.PreviousFields?.NFTokens) ids(node.FinalFields?.NFTokens).forEach((i: string) => before.add(i));
  }
  return [...after].filter((i) => !before.has(i));
}

/** Pure check of an XRPL `tx` result for an NFTokenMint / NFTokenBurn by the session wallet. */
export function verifyNftTx(r: Record<string, any> | null | undefined, e: NftExpect): NftVerdict {
  if (!r || r.error) return { ok: false, reason: 'not found on ledger yet', pending: true };
  if (r.validated !== true) return { ok: false, reason: 'not validated yet', pending: true };
  const tx = (r.tx_json && typeof r.tx_json === 'object' ? { ...r, ...r.tx_json } : r) as Record<string, any>;
  const meta = (r.meta || r.metaData) as Record<string, any> | undefined;
  const hash = String(r.hash || tx.hash || '').toUpperCase();
  if (hash && hash !== e.txid.toUpperCase()) return { ok: false, reason: 'hash mismatch' };
  if (!meta || meta.TransactionResult !== 'tesSUCCESS') return { ok: false, reason: `ledger result ${meta?.TransactionResult || 'missing'}` };
  if (tx.Account !== e.wallet) return { ok: false, reason: 'transaction not from the session wallet' };
  const claimed = e.nftokenId ? String(e.nftokenId).toUpperCase() : null;

  if (e.kind === 'mint') {
    if (tx.TransactionType !== 'NFTokenMint') return { ok: false, reason: 'not an NFTokenMint' };
    if (tx.Issuer && tx.Issuer !== e.wallet) return { ok: false, reason: 'minted for another issuer' };
    const memo = memoJson(tx, hex('ursa-invoice'));
    if (!memo || String(memo.id) !== e.invoiceId) return { ok: false, reason: 'wrong invoice' };
    let id = typeof meta.nftoken_id === 'string' ? meta.nftoken_id.toUpperCase() : '';
    if (!id) {
      const added = mintedIdsFromMeta(meta);
      id = claimed && added.includes(claimed) ? claimed : added.length === 1 ? added[0] : '';
    }
    if (!NFT_ID_RX.test(id)) return { ok: false, reason: 'minted NFTokenID not found' };
    if (claimed && claimed !== id) return { ok: false, reason: 'NFTokenID mismatch' };
    return { ok: true, txid: e.txid.toUpperCase(), nftokenId: id };
  }

  if (tx.TransactionType !== 'NFTokenBurn') return { ok: false, reason: 'not an NFTokenBurn' };
  if (tx.Owner && tx.Owner !== e.wallet) return { ok: false, reason: 'NFT not owned by the session wallet' };
  const burned = String(tx.NFTokenID || '').toUpperCase();
  if (!claimed || !NFT_ID_RX.test(burned) || burned !== claimed) return { ok: false, reason: "burned NFT is not this invoice's NFT" };
  return { ok: true, txid: e.txid.toUpperCase(), nftokenId: burned };
}
