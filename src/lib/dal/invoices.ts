import 'server-only';
import { randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { DalError, db, requireWallet } from './core';
import type { InvoiceRow } from './pay-math';
import { isSafeLogo } from '../invoice-html';
import { isValidClassicAddress } from 'xrpl';
import { serverXrplNetwork } from '../xrpl-network';
import { serverEnv } from '../env.server';
import { dispatchSaasWebhook } from '../saas/webhooks';
import { deriveBip84Address } from '../btc/xpub';
import { BTC_QUOTE_WINDOW_MIN, getBtcUsdSpot, satsForUsdCents } from '../btc/quote';
import { checkBtcAddressPayment, type BtcPaymentCheckResult } from '../btc/mempool';

const COLS = 'id, wallet_address, items, total, xrp_amount, receiver, status, created_at';

function dbFail(_error: unknown): never {
  throw new DalError(503, 'Invoice lookup failed');
}

function cleanId(id: unknown): string {
  const s = String(id ?? '').trim();
  if (!s || s.length > 128) throw new DalError(400, 'Missing invoice id');
  return s;
}

/** Invoice owned by the signed-in wallet. Another wallet's invoice is reported as 404. */
export async function getOwnedInvoice(id: unknown): Promise<{ wallet: string; row: InvoiceRow }> {
  const wallet = await requireWallet();
  const { data, error } = await db()
    .from('invoices')
    .select(COLS)
    .eq('id', cleanId(id))
    .eq('wallet_address', wallet)
    .maybeSingle();
  if (error) dbFail(error);
  if (!data) throw new DalError(404, 'Invoice not found');
  return { wallet, row: data as InvoiceRow };
}

/** New pay token: 256 random bits as 64 hex chars (same shape as the 0005 backfill). */
export const newPayToken = () => randomBytes(32).toString('hex');
/** 0008: random XRPL DestinationTag in 1..4294967295 (UInt32, no 0). Unique index catches collisions. */
export const newDestinationTag = () => randomInt(1, 4294967296);
const PAY_TOKEN_RX = /^[A-Za-z0-9_-]{32,128}$/;

function tokenEquals(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Invoice as seen by a payer (the client paying it, usually not signed in).
 * Requires the invoice id AND its unguessable pay_token (0005). A wrong, missing or unset
 * token is reported as 404, same as an unknown id. Returns only the fields needed to pay.
 */
async function loadByPayToken(id: unknown, payToken: unknown, cols: string): Promise<Record<string, any>> {
  const token = String(payToken ?? '');
  if (!PAY_TOKEN_RX.test(token)) throw new DalError(404, 'Invoice not found');
  const q = (c: string) => db().from('invoices').select(`${c}, pay_token`).eq('id', cleanId(id)).maybeSingle();
  let { data, error } = await q(`${cols}, destination_tag`);
  if (error && MISSING_COL.has((error as { code?: string }).code ?? '')) ({ data, error } = await q(cols)); // 0008 not applied yet
  if (error) dbFail(error); // incl. 0005 not applied: fail closed (503)
  const stored = (data as { pay_token?: string | null } | null)?.pay_token;
  if (!data || !stored || !tokenEquals(stored, token)) throw new DalError(404, 'Invoice not found');
  const { pay_token: _omit, ...row } = data as Record<string, any>;
  return row;
}

export async function getPayableInvoice(id: unknown, payToken: unknown): Promise<InvoiceRow> {
  const row = await loadByPayToken(id, payToken, COLS);
  try {
    const { data: ex, error: exErr } = await db().from('invoices').select('expires_at').eq('id', String(row.id)).maybeSingle();
    if (!exErr && ex) (row as Record<string, any>).expires_at = (ex as { expires_at?: string | null }).expires_at ?? null;
  } catch {
    // 0014 not applied yet
  }
  return row as InvoiceRow;
}

/** Payer-safe view of an invoice for the public /pay page. Allow-listed fields only. */
export interface PayerView {
  id: string;
  status: string;
  payable: boolean;
  currency: 'USD';
  payee: string;
  receiver: string;
  dueDate: string | null;
  description: string | null;
  items: { desc: string; qty: number; price: number }[];
  subtotal: number | null;
  fee: number | null;
  total: number | null;
  /** XRP amount stored on the invoice (display only; XRP is valued at a ledger price when paid). */
  xrpAmount: number | null;
  /** 0008 DestinationTag for exchange payers; null if not assigned. */
  destinationTag: number | null;
  issuerLogo: string | null;
  /** 0012: who settled the client payment. null when unpaid / legacy. */
  paidBy: 'agent' | 'human' | null;
  /** Server XRPL network for Testnet pill (never from the client). */
  network: 'mainnet' | 'testnet';
  /**
   * Optional preferred settlement asset when the column exists (legacy unpaid may be USDC).
   * Billing currency stays USD above; this is the asset the invoice preferred for settlement.
   */
  preferredAsset: string | null;
  /** 0014: true when invoice has expired and is no longer payable. */
  expired: boolean;
  expiresAt: string | null;
  /** 0014: safe redirect URL after payment completes (SaaS checkout only). */
  successUrl: string | null;
  /** 0014: true when native USD (Stripe) Checkout is configured on the server. */
  fiatAvailable: boolean;
  /** 0015: true when seller has a watch-only BTC XPUB (or BTC_XPUB env) configured. */
  btcAvailable: boolean;
}

export async function getPayerView(id: unknown, payToken: unknown): Promise<PayerView> {
  const r = await loadByPayToken(id, payToken, 'id, wallet_address, items, total, xrp_amount, receiver, status, from_name, due_date, description');
  // Optional preferred_asset (legacy USDC unpaid); missing column must not break the pay page.
  let preferredAsset: string | null = null;
  try {
    const { data: prow, error: perr } = await db().from('invoices').select('preferred_asset').eq('id', String(r.id)).maybeSingle();
    if (!perr && prow) {
      const raw = String((prow as { preferred_asset?: string | null }).preferred_asset || '').toUpperCase();
      if (raw) preferredAsset = raw.slice(0, 16);
    }
  } catch {
    preferredAsset = null;
  }
  // 0012 payer is optional: a missing column must not break the pay page.
  let rawPayer = '';
  try {
    const { data: prow, error: perr } = await db().from('invoices').select('payer').eq('id', String(r.id)).maybeSingle();
    if (!perr && prow) rawPayer = String((prow as { payer?: string | null }).payer || '').toLowerCase();
  } catch {
    rawPayer = '';
  }
  // 0014 SaaS checkout fields (optional when 0014 isn't applied yet).
  let expiresAt: string | null = null;
  let successUrl: string | null = null;
  try {
    const { data: srow, error: serr } = await db()
      .from('invoices')
      .select('expires_at, success_url')
      .eq('id', String(r.id))
      .maybeSingle();
    if (!serr && srow) {
      const sObj = srow as { expires_at?: string | null; success_url?: string | null };
      expiresAt = sObj.expires_at ? String(sObj.expires_at).slice(0, 40) : null;
      if (sObj.success_url && /^https?:\/\//i.test(String(sObj.success_url))) {
        successUrl = String(sObj.success_url).slice(0, 500);
      }
    }
  } catch {
    expiresAt = null;
    successUrl = null;
  }
  const issuerLogo = await loadIssuerLogo(String(r.wallet_address || ''));
  const a = checkAmounts(r as InvoiceRow);
  const status = String(r.status || '').toLowerCase();
  const expired = isInvoiceExpired({ expires_at: expiresAt });
  const paidBy: 'agent' | 'human' | null =
    rawPayer === 'agent' || rawPayer === 'human' ? rawPayer : null;
  let network: 'mainnet' | 'testnet' = 'mainnet';
  try {
    network = serverXrplNetwork().network;
  } catch {
    network = 'mainnet';
  }
  let fiatAvailable = false;
  try {
    fiatAvailable = serverEnv.isStripeConfigured();
  } catch {
    fiatAvailable = false;
  }
  let btcAvailable = false;
  try {
    if (serverEnv.btcXpub()) {
      btcAvailable = true;
    } else if (r.wallet_address) {
      const { data: bx } = await db()
        .from('profiles')
        .select('btc_xpub')
        .eq('wallet_address', String(r.wallet_address))
        .maybeSingle();
      btcAvailable = Boolean((bx as { btc_xpub?: string | null } | null)?.btc_xpub);
    }
  } catch {
    btcAvailable = false;
  }
  return {
    id: String(r.id),
    status: expired && isPayableStatus(status) ? 'expired' : status,
    payable: isPayableStatus(status) && !expired && a.ok,
    currency: 'USD',
    payee: String(r.from_name || '').slice(0, 200),
    receiver: String(r.receiver || ''),
    dueDate: r.due_date ? String(r.due_date).slice(0, 40) : null,
    description: r.description ? String(r.description).slice(0, 2000) : null,
    items: (Array.isArray(r.items) ? r.items : []).slice(0, 50).map((i: any) => ({
      desc: String(i?.desc ?? '').slice(0, 500),
      // NaN/Infinity would serialize as null; send null explicitly so the page shows '—'.
      qty: Number.isFinite(Number(i?.qty ?? 1)) ? Number(i?.qty ?? 1) : (null as unknown as number),
      price: Number.isFinite(Number(i?.price)) ? Number(i?.price) : (null as unknown as number),
    })),
    subtotal: a.ok ? a.subtotal : null,
    fee: a.ok ? a.feeCents / 100 : null,
    total: a.ok ? a.total : null,
    xrpAmount: Number(r.xrp_amount) > 0 ? Number(r.xrp_amount) : null,
    destinationTag: isDestinationTag(Number(r.destination_tag)) ? Number(r.destination_tag) : null,
    issuerLogo,
    paidBy,
    network,
    preferredAsset,
    expired,
    expiresAt,
    successUrl,
    fiatAvailable,
    btcAvailable,
  };
}

/** Issuer's uploaded logo for the pay page: only a safe image data URL, else null (never fails the view). */
async function loadIssuerLogo(wallet: string): Promise<string | null> {
  if (!wallet) return null;
  try {
    const { data, error } = await db().from('profiles').select('logo_data_url').eq('wallet_address', wallet).maybeSingle();
    if (error) return null;
    const v = (data as { logo_data_url?: unknown } | null)?.logo_data_url;
    return isSafeLogo(v) ? v : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Owner-scoped invoice CRUD (PR B). Every query filters on the session wallet.
// ---------------------------------------------------------------------------
import { checkAmounts, invoiceQuote, isFeePayableStatus, isInvoiceExpired, isPayableStatus } from './pay-math';
import { canOwnerTransition } from './transitions';
import { fetchLedgerTx } from '../xrpl-tx';
import { getXumm } from '../xaman.server';
import { isDestinationTag, txidFromPayload, verifyNftTx } from './verify-payload';

export const TX_PENDING_CODE = 'TX_PENDING';
function coded(status: 409 | 422, msg: string, code: string): DalError {
  const e = new DalError(status, msg);
  (e as DalError & { code?: string }).code = code;
  return e;
}

/** txid from an explicit hash, or from a signed Xaman payload uuid (server reads Xaman). */
async function resolveTxid(input: Record<string, any>, hashKey: string): Promise<string> {
  const h = String(input?.[hashKey] || '').trim();
  if (h) {
    if (!/^[A-F0-9]{64}$/i.test(h)) throw new DalError(400, 'Invalid transaction hash');
    return h.toUpperCase();
  }
  const uuid = String(input?.payload_uuid || '');
  if (!/^[0-9a-f-]{36}$/i.test(uuid)) throw new DalError(400, 'Missing transaction hash');
  const x = txidFromPayload((await getXumm().payload.get(uuid)) as any);
  if (!x.ok) throw x.pending ? coded(409, 'Waiting for the Xaman signature', TX_PENDING_CODE) : new DalError(422, `Xaman: ${x.reason}`);
  return x.txid;
}

/**
 * minted / burned only after the NFT tx is on a validated ledger with tesSUCCESS, sent by the
 * session wallet, for this invoice (mint memo) / this invoice's NFT (burn). Returns the NFTokenID.
 */
async function verifyNftChange(wallet: string, row: InvoiceRow, kind: 'mint' | 'burn', input: Record<string, any>): Promise<{ txid: string; nftokenId: string }> {
  const txid = await resolveTxid(input, kind === 'mint' ? 'xrpl_tx_hash' : 'burn_tx_hash');
  let stored: string | null = null;
  if (kind === 'burn') {
    const { data, error } = await db().from('invoices').select('nftoken_id').eq('id', row.id).eq('wallet_address', wallet).maybeSingle();
    if (error) dbFail(error);
    stored = (data as { nftoken_id?: string | null } | null)?.nftoken_id ?? null;
    if (!stored) throw new DalError(409, 'No NFT on record for this invoice');
  }
  const v = verifyNftTx(await fetchLedgerTx(txid), {
    txid,
    kind,
    wallet,
    invoiceId: String(row.id),
    nftokenId: kind === 'burn' ? stored : str(input?.nftoken_id, 128),
  });
  if (!v.ok) throw v.pending ? coded(409, `Ledger: ${v.reason}`, TX_PENDING_CODE) : new DalError(422, `Ledger check failed: ${v.reason}`);
  return { txid: v.txid, nftokenId: v.nftokenId };
}

const MISSING_COL = new Set(['42703', 'PGRST204']);

/** All invoices owned by the session wallet, newest first. */
export async function listMyInvoices(): Promise<Record<string, unknown>[]> {
  const wallet = await requireWallet();
  const { data, error } = await db()
    .from('invoices')
    .select('*')
    .eq('wallet_address', wallet)
    .order('created_at', { ascending: false });
  if (error) dbFail(error);
  return (data ?? []) as Record<string, unknown>[];
}

const str = (v: unknown, max = 2000) => (v === undefined || v === null || v === '' ? null : String(v).slice(0, max));

/** Statuses where the client has paid but the platform fee may still be owed. */
export const FEE_OWED_STATUSES = ['paid_fee_due', 'paid', 'activated', 'minted'] as const;

/**
 * Unpaid-fee block: id of an invoice owned by `wallet` whose platform fee is still owed
 * (fee-owed status and fee_paid_at null), or null if none.
 */
export async function findUnpaidFeeInvoice(wallet: string): Promise<string | null> {
  const { data, error } = await db()
    .from('invoices')
    .select('id')
    .eq('wallet_address', wallet)
    .in('status', FEE_OWED_STATUSES as unknown as string[])
    .is('fee_paid_at', null)
    .limit(1);
  if (error) dbFail(error);
  return Array.isArray(data) && data.length ? String((data[0] as { id: string }).id) : null;
}

export const FEE_BLOCK_CODE = 'FEE_DUE';
async function assertNoUnpaidFee(wallet: string): Promise<void> {
  const owed = await findUnpaidFeeInvoice(wallet);
  if (owed) {
    const e = new DalError(409, `Pay the platform fee on invoice ${owed} before creating or sending new invoices.`);
    (e as DalError & { code?: string }).code = FEE_BLOCK_CODE;
    throw e;
  }
}

/**
 * M2 switch (pending VERT): when true, the receiving address must be the owner's own wallet.
 * When false, any checksum-valid classic address is accepted. Blank always means the session wallet.
 */
export const RECEIVER_MUST_BE_OWNER = true; // VERT 15:31 CT: pay only into the creator's own wallet

/** Receiving address for a new invoice: blank -> session wallet; checksum-validated (xrpl). */
export function resolveReceiver(input: unknown, wallet: string, mustBeOwner = RECEIVER_MUST_BE_OWNER): string {
  const receiver = String(input ?? '').trim() || wallet;
  if (!isValidClassicAddress(receiver)) throw new DalError(400, 'Invalid receiver address');
  if (mustBeOwner && receiver !== wallet) throw new DalError(400, 'Receiver must be your connected wallet');
  return receiver;
}

/** Insert a new draft owned by the session wallet. Amounts are validated server-side. */
export async function createMyInvoice(input: Record<string, any>): Promise<{ id: string }> {
  const wallet = await requireWallet();
  const id = cleanId(input?.id);
  if (!/^INV-[A-Za-z0-9-]{6,80}$/.test(id)) throw new DalError(400, 'Invalid invoice id');
  // VERT 2026-11-03: refuse new invoices that prefer USDC (legacy unpaid still open for pay).
  const pref = String(input?.preferred_asset ?? input?.currency ?? input?.settlementAsset ?? '').toUpperCase();
  if (pref === 'USDC' || String(input?.settlement_rail || '').toLowerCase() === 'xrpl_usdc') {
    throw new DalError(422, 'USDC is no longer accepted. Create invoices for RLUSD (default) or XRP.');
  }
  const items = Array.isArray(input?.items)
    ? input.items.slice(0, 50).map((i: any) => ({ desc: str(i?.desc, 500) ?? '', qty: Number(i?.qty ?? 1), price: Number(i?.price) }))
    : [];
  const receiver = resolveReceiver(input?.receiver, wallet);
  const row = {
    id,
    wallet_address: wallet,
    from_name: str(input?.from_name, 200),
    to_name: str(input?.to_name, 200),
    items,
    total: Number(input?.total),
    xrp_amount: Number(input?.xrp_amount) > 0 ? Number(input.xrp_amount) : null,
    receiver,
    due_date: str(input?.due_date, 40),
    description: str(input?.description),
    status: 'draft',
  };
  const a = checkAmounts({ ...row, status: 'draft' });
  if (!a.ok) throw new DalError(400, a.error);
  await assertNoUnpaidFee(wallet);
  const ins = (extra: Record<string, unknown>) => db().from('invoices').insert([{ ...row, ...extra }]);
  const missing = (e: unknown) => MISSING_COL.has((e as { code?: string } | null)?.code ?? '');
  const tagClash = (e: unknown) => isUnique(e) && /destination_tag/i.test(JSON.stringify(e));
  const token = newPayToken();
  let { error } = await ins({ pay_token: token, destination_tag: newDestinationTag() });
  for (let i = 0; i < 3 && error && tagClash(error); i++) ({ error } = await ins({ pay_token: token, destination_tag: newDestinationTag() }));
  if (error && missing(error)) ({ error } = await ins({ pay_token: token })); // 0008 not applied yet
  if (error && missing(error)) ({ error } = await ins({})); // 0005 not applied yet
  if (error) {
    if ((error as { code?: string }).code === '23505') throw new DalError(400, 'Invoice id already exists');
    dbFail(error);
  }
  return { id };
}

/** Update an existing owned row; retries without optional columns if they don't exist yet. */
async function updateOwned(wallet: string, id: string, core: Record<string, unknown>, optional: Record<string, unknown> = {}) {
  const run = (patch: Record<string, unknown>) =>
    db().from('invoices').update(patch).eq('id', id).eq('wallet_address', wallet).select('id');
  let { data, error } = await run({ ...core, ...optional });
  if (error && (error as { code?: string }).code === '23505') throw new DalError(409, 'This ledger transaction is already recorded on another invoice');
  if (error && MISSING_COL.has((error as { code?: string }).code ?? '') && Object.keys(optional).length) {
    console.warn('[invoices] optional column missing, saved without:', Object.keys(optional).join(','));
    ({ data, error } = await run(core));
  }
  if (error) dbFail(error);
  if (!Array.isArray(data) || data.length === 0) throw new DalError(404, 'Invoice not found');
}

/**
 * Owner-requested status change. Only transitions in transitions.ts are allowed;
 * 'settled' and payer-paid states are never set from here (server verification only).
 */
export async function setMyInvoiceStatus(id: unknown, input: Record<string, any>): Promise<{ status: string }> {
  const { wallet, row } = await getOwnedInvoice(id);
  const to = String(input?.status || '').toLowerCase();
  if (!canOwnerTransition(row.status, to)) {
    throw new DalError(400, `Status change ${row.status || 'none'} -> ${to || 'none'} not allowed`);
  }
  if (to === 'sent') await assertNoUnpaidFee(wallet);
  if (to === 'burned') {
    // C1: burning must not lift the fee block. Refuse minted -> burned until this invoice's fee is paid.
    const { data, error } = await db()
      .from('invoices')
      .select('fee_paid_at')
      .eq('id', row.id)
      .eq('wallet_address', wallet)
      .maybeSingle();
    if (error) dbFail(error);
    if (!(data as { fee_paid_at?: string | null } | null)?.fee_paid_at) {
      const e = new DalError(409, `Pay the platform fee on invoice ${row.id} before burning its NFT.`);
      (e as DalError & { code?: string }).code = FEE_BLOCK_CODE;
      throw e;
    }
  }
  if (to === 'minted' && String(row.status || '').toLowerCase() === 'settled') {
    // settled -> minted only once the fee is recorded as paid. Can't read it -> refuse (503).
    const { data, error } = await db()
      .from('invoices')
      .select('fee_paid_at')
      .eq('id', row.id)
      .eq('wallet_address', wallet)
      .maybeSingle();
    if (error) dbFail(error);
    if (!(data as { fee_paid_at?: string | null } | null)?.fee_paid_at) {
      throw coded(409, `Platform fee on invoice ${row.id} is not recorded as paid`, FEE_BLOCK_CODE);
    }
  }
  const core: Record<string, unknown> = { status: to };
  if (to === 'minted') {
    const v = await verifyNftChange(wallet, row, 'mint', input);
    // Required, not optional: if the columns are missing (0006 not applied) the update fails closed.
    core.nftoken_id = v.nftokenId; // from the ledger, not the client
    core.xrpl_tx_hash = v.txid;
  }
  if (to === 'burned') {
    await verifyNftChange(wallet, row, 'burn', input);
    core.nftoken_id = null;
  }
  const optional: Record<string, unknown> = {};
  if (to === 'paid_fee_due') {
    // Owner-asserted payment (e.g. an exchange payment sent without the destination tag).
    // Lands in paid_fee_due, so the platform fee is still owed and the unpaid-fee block applies.
    // 0008 records it as manual (paid_manually_at); if 0008 isn't applied it's saved without it, with a warning.
    optional.paid_manually_at = new Date().toISOString();
  }
  await updateOwned(wallet, row.id, core, optional);
  return { status: to };
}

export async function deleteMyInvoice(id: unknown): Promise<void> {
  const wallet = await requireWallet();
  const { data, error } = await db()
    .from('invoices')
    .delete()
    .eq('id', cleanId(id))
    .eq('wallet_address', wallet)
    .select('id');
  if (error) dbFail(error);
  if (!Array.isArray(data) || data.length === 0) throw new DalError(404, 'Invoice not found');
}

const isUnique = (e: unknown) => (e as { code?: string } | null)?.code === '23505';
const isMissingCol = (e: unknown) => MISSING_COL.has((e as { code?: string } | null)?.code ?? '');

export type PaymentPayer = 'agent' | 'human';

/**
 * Server-verified client payment: sent/overdue -> paid_fee_due, storing payment_tx_hash
 * (UNIQUE after 0003, so a txid can't settle two invoices). Optional payer ('agent' | 'human')
 * from 0012; column missing -> status+hash only. No session needed (payer).
 */
export async function markInvoicePaidVerified(
  id: string,
  txid: string,
  payer?: PaymentPayer | null,
): Promise<boolean> {
  const run = (patch: Record<string, unknown>) =>
    db().from('invoices').update(patch).eq('id', id).in('status', ['sent', 'overdue']).select('id');
  const withPayer =
    payer === 'agent' || payer === 'human'
      ? { status: 'paid_fee_due', payment_tx_hash: txid, payer }
      : { status: 'paid_fee_due', payment_tx_hash: txid };
  let { data, error } = await run(withPayer);
  if (error && isMissingCol(error) && payer) ({ data, error } = await run({ status: 'paid_fee_due', payment_tx_hash: txid }));
  if (error && isMissingCol(error)) ({ data, error } = await run({ status: 'paid_fee_due' }));
  if (error && isUnique(error)) throw new DalError(409, 'Transaction already used for another invoice');
  if (error) dbFail(error);
  const won = Array.isArray(data) && data.length === 1;
  if (won) {
    try {
      const { data: meta, error: metaErr } = await db()
        .from('invoices')
        .select('app_id, total')
        .eq('id', id)
        .maybeSingle();
      const appId = !metaErr ? (meta as { app_id?: string | null } | null)?.app_id : null;
      if (appId) {
        const { data: appRow } = await db()
          .from('saas_apps')
          .select('auto_waive_fee')
          .eq('id', appId)
          .maybeSingle();
        if ((appRow as { auto_waive_fee?: boolean } | null)?.auto_waive_fee) {
          const now = new Date().toISOString();
          await db()
            .from('invoices')
            .update({ status: 'settled', fee_paid_at: now, fee_waived_at: now, fee_waived_by: 'saas_auto' })
            .eq('id', id);
        }
        await dispatchSaasWebhook({
          type: 'checkout.session.completed',
          invoiceId: id,
          eventRef: txid,
          settlementRail: 'xrpl',
          amountTotalUsd: Number((meta as { total?: number } | null)?.total ?? 0),
          externalRef: txid,
        });
      }
    } catch {
      // Never fail XRPL payment verification if optional SaaS hook fails.
    }
  }
  return won;
}

/**
 * Record a verified native-USD fiat settlement from Stripe Checkout webhook.
 * Idempotent by status/fiat_session_id; validates integer cents before marking paid.
 */
export async function markInvoiceFiatPaid(args: {
  invoiceId: string;
  sessionId: string;
  paymentIntentId: string | null;
  rail: 'fiat_card' | 'fiat_ach';
  amountTotalCents: number;
}): Promise<boolean> {
  const { data: inv, error: invErr } = await db()
    .from('invoices')
    .select(`${COLS}, app_id, fiat_session_id`)
    .eq('id', args.invoiceId)
    .maybeSingle();
  if (invErr) dbFail(invErr);
  if (!inv) return false;
  const row = inv as InvoiceRow & { app_id?: string | null; fiat_session_id?: string | null };
  if (row.fiat_session_id === args.sessionId && !isPayableStatus(row.status)) {
    return false; // already processed
  }
  if (!isPayableStatus(row.status)) return false;

  const amounts = checkAmounts(row);
  if (!amounts.ok || amounts.totalCents !== args.amountTotalCents) {
    throw new DalError(409, 'Fiat settlement amount mismatch');
  }

  let autoSettle = false;
  if (row.app_id) {
    const { data: appRow } = await db()
      .from('saas_apps')
      .select('auto_waive_fee')
      .eq('id', row.app_id)
      .maybeSingle();
    autoSettle = Boolean((appRow as { auto_waive_fee?: boolean } | null)?.auto_waive_fee);
  }
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: autoSettle ? 'settled' : 'paid_fee_due',
    settlement_rail: args.rail,
    fiat_session_id: args.sessionId,
    fiat_payment_intent_id: args.paymentIntentId,
    payer: 'human',
    ...(autoSettle ? { fee_paid_at: now, fee_waived_at: now, fee_waived_by: 'saas_auto' } : {}),
  };

  const { data, error } = await db()
    .from('invoices')
    .update(patch)
    .eq('id', args.invoiceId)
    .in('status', ['sent', 'overdue'])
    .select('id');
  if (error && isUnique(error)) throw new DalError(409, 'Fiat session already applied to another invoice');
  if (error) dbFail(error);
  const won = Array.isArray(data) && data.length === 1;
  if (won && row.app_id) {
    await dispatchSaasWebhook({
      type: 'checkout.session.completed',
      invoiceId: args.invoiceId,
      eventRef: args.sessionId,
      settlementRail: args.rail,
      amountTotalUsd: amounts.total,
      externalRef: args.paymentIntentId || args.sessionId,
    });
  }
  return won;
}

/** Handle Stripe charge.refunded / charge.dispute.created so SaaS apps can revoke access. */
export async function markInvoiceFiatReversed(args: {
  paymentIntentId: string;
  kind: 'refunded' | 'disputed';
  eventRef: string;
}): Promise<boolean> {
  const { data: inv, error: invErr } = await db()
    .from('invoices')
    .select('id, app_id, total, settlement_rail')
    .eq('fiat_payment_intent_id', args.paymentIntentId)
    .maybeSingle();
  if (invErr) dbFail(invErr);
  if (!inv) return false;
  const row = inv as { id: string; app_id?: string | null; total?: number; settlement_rail?: string | null };
  const now = new Date().toISOString();
  const patch =
    args.kind === 'refunded'
      ? { status: 'refunded', refunded_at: now }
      : { status: 'disputed', disputed_at: now };

  const { data, error } = await db()
    .from('invoices')
    .update(patch)
    .eq('id', row.id)
    .select('id');
  if (error) dbFail(error);
  const updated = Array.isArray(data) && data.length === 1;
  if (updated && row.app_id) {
    await dispatchSaasWebhook({
      type: args.kind === 'refunded' ? 'payment.refunded' : 'charge.disputed',
      invoiceId: row.id,
      eventRef: args.eventRef,
      settlementRail: row.settlement_rail || 'fiat_card',
      amountTotalUsd: Number(row.total ?? 0),
      externalRef: args.paymentIntentId,
    });
  }
  return updated;
}

export interface BtcQuoteResult {
  address: string;
  network: 'mainnet' | 'testnet';
  sats: number;
  btcAmount: string;
  rateUsd: number;
  expiresAt: string;
  bip21Uri: string;
  confirmationsRequired: number;
}

async function resolveSellerBtcXpub(walletAddress: string): Promise<{ xpub: string; fromProfile: boolean; nextIndex: number }> {
  const { data: pRow, error: pErr } = await db()
    .from('profiles')
    .select('btc_xpub, btc_next_index')
    .eq('wallet_address', walletAddress)
    .maybeSingle();
  if (pErr && isMissingCol(pErr)) {
    throw new DalError(503, 'Bitcoin rail needs database migration 0015');
  }
  if (!pErr && pRow) {
    const xpub = String((pRow as { btc_xpub?: string | null }).btc_xpub || '').trim();
    if (xpub) {
      return {
        xpub,
        fromProfile: true,
        nextIndex: Number((pRow as { btc_next_index?: number }).btc_next_index ?? 0),
      };
    }
  }
  const envXpub = serverEnv.btcXpub();
  if (!envXpub) throw new DalError(409, 'Bitcoin is not enabled for this invoice');
  return {
    xpub: envXpub,
    fromProfile: Boolean(pRow),
    nextIndex: Number((pRow as { btc_next_index?: number } | null)?.btc_next_index ?? 0),
  };
}

/**
 * Assign a unique BIP84 BTC address (derived from watch-only XPUB) and lock a 15-min BTC/USD quote.
 * Reuses the existing address/quote if still valid so page reloads never churn addresses.
 */
export async function assignOrRefreshBtcQuote(invoiceId: unknown, payToken: unknown): Promise<BtcQuoteResult> {
  const row = await getPayableInvoice(invoiceId, payToken);
  const quote = invoiceQuote(row);
  if (!quote.ok) throw new DalError((quote.status ?? 409) as 409, quote.error);
  const amounts = checkAmounts(row);
  if (!amounts.ok) throw new DalError(400, amounts.error);

  const confirmationsRequired = serverEnv.btcMinConfirmations();
  const { data: cur, error: curErr } = await db()
    .from('invoices')
    .select('btc_address, btc_derivation_index, btc_sats, btc_quote_rate, btc_quote_expires_at')
    .eq('id', row.id)
    .maybeSingle();
  if (curErr && isMissingCol(curErr)) {
    throw new DalError(503, 'Bitcoin rail needs database migration 0015');
  }
  if (curErr) dbFail(curErr);

  const c = (cur ?? {}) as {
    btc_address?: string | null;
    btc_sats?: number | null;
    btc_quote_rate?: number | null;
    btc_quote_expires_at?: string | null;
  };
  const nowMs = Date.now();
  if (c.btc_address && c.btc_sats && c.btc_quote_expires_at && Date.parse(String(c.btc_quote_expires_at)) > nowMs + 30_000) {
    const sats = Number(c.btc_sats);
    const btcAmount = (sats / 1e8).toFixed(8);
    return {
      address: String(c.btc_address),
      network: String(c.btc_address).startsWith('tb1') ? 'testnet' : 'mainnet',
      sats,
      btcAmount,
      rateUsd: Number(c.btc_quote_rate ?? 0),
      expiresAt: String(c.btc_quote_expires_at),
      bip21Uri: `bitcoin:${c.btc_address}?amount=${btcAmount}`,
      confirmationsRequired,
    };
  }

  const spot = await getBtcUsdSpot();
  if (!spot) throw new DalError(503, 'Bitcoin price unavailable, try again shortly');
  const sats = satsForUsdCents(amounts.totalCents, spot);
  if (!sats) throw new DalError(400, 'Could not compute BTC quote');
  const expiresAt = new Date(nowMs + BTC_QUOTE_WINDOW_MIN * 60_000).toISOString();

  let address = c.btc_address ? String(c.btc_address) : '';
  let network: 'mainnet' | 'testnet' = address.startsWith('tb1') ? 'testnet' : 'mainnet';
  let derivIndex: number | null = null;

  if (!address) {
    const seller = await resolveSellerBtcXpub(String(row.wallet_address));
    let idx = Math.max(0, seller.nextIndex);
    for (let attempt = 0; attempt < 5; attempt++) {
      if (seller.fromProfile) {
        const { data: adv } = await db()
          .from('profiles')
          .update({ btc_next_index: idx + 1 })
          .eq('wallet_address', row.wallet_address)
          .eq('btc_next_index', idx)
          .select('btc_next_index')
          .maybeSingle();
        if (!adv) {
          const { data: latest } = await db()
            .from('profiles')
            .select('btc_next_index')
            .eq('wallet_address', row.wallet_address)
            .maybeSingle();
          idx = Number((latest as { btc_next_index?: number } | null)?.btc_next_index ?? idx + 1);
          continue;
        }
      } else {
        idx = randomInt(1, 1_000_000_000);
      }
      const derived = deriveBip84Address(seller.xpub, idx);
      address = derived.address;
      network = derived.network;
      derivIndex = idx;
      const { error: upErr } = await db()
        .from('invoices')
        .update({
          btc_address: address,
          btc_derivation_index: derivIndex,
          btc_sats: sats,
          btc_quote_rate: spot,
          btc_quote_expires_at: expiresAt,
        })
        .eq('id', row.id)
        .in('status', ['sent', 'overdue']);
      if (!upErr) break;
      if (isUnique(upErr)) {
        address = '';
        idx++;
        continue;
      }
      dbFail(upErr);
    }
    if (!address) throw new DalError(503, 'Could not allocate Bitcoin address');
  } else {
    const { error: upErr } = await db()
      .from('invoices')
      .update({ btc_sats: sats, btc_quote_rate: spot, btc_quote_expires_at: expiresAt })
      .eq('id', row.id)
      .in('status', ['sent', 'overdue']);
    if (upErr) dbFail(upErr);
  }

  const btcAmount = (sats / 1e8).toFixed(8);
  return {
    address,
    network,
    sats,
    btcAmount,
    rateUsd: spot,
    expiresAt,
    bip21Uri: `bitcoin:${address}?amount=${btcAmount}`,
    confirmationsRequired,
  };
}

/** Check Mempool/Blockstream for an invoice's assigned BTC address and settle once confirmed. */
export async function verifyBtcPayment(invoiceId: unknown, payToken: unknown): Promise<BtcPaymentCheckResult> {
  const row = await getPayableInvoice(invoiceId, payToken);
  const quote = invoiceQuote(row);
  if (!quote.ok) throw new DalError((quote.status ?? 409) as 409, quote.error);
  const amounts = checkAmounts(row);
  if (!amounts.ok) throw new DalError(400, amounts.error);

  const { data: btcRow, error: btcErr } = await db()
    .from('invoices')
    .select('btc_address, btc_sats, btc_quote_expires_at, app_id')
    .eq('id', row.id)
    .maybeSingle();
  if (btcErr && isMissingCol(btcErr)) throw new DalError(503, 'Bitcoin rail needs database migration 0015');
  if (btcErr) dbFail(btcErr);

  const br = (btcRow ?? {}) as {
    btc_address?: string | null;
    btc_sats?: number | null;
    btc_quote_expires_at?: string | null;
    app_id?: string | null;
  };
  if (!br.btc_address || !br.btc_sats) {
    throw new DalError(409, 'Generate a Bitcoin payment address first');
  }

  const network: 'mainnet' | 'testnet' = String(br.btc_address).startsWith('tb1') ? 'testnet' : 'mainnet';
  const check = await checkBtcAddressPayment({
    address: String(br.btc_address),
    network,
    requiredSats: Number(br.btc_sats),
    minConfirmations: serverEnv.btcMinConfirmations(),
  });

  if (!check.paid) {
    // If quote expired with no incoming tx at all, ask payer to refresh quote.
    if (!check.pending && br.btc_quote_expires_at && Date.parse(String(br.btc_quote_expires_at)) <= Date.now()) {
      return { paid: false, pending: false, reason: 'BTC quote expired. Refresh quote for current BTC price.' };
    }
    return check;
  }

  let autoSettle = false;
  if (br.app_id) {
    const { data: appRow } = await db()
      .from('saas_apps')
      .select('auto_waive_fee')
      .eq('id', br.app_id)
      .maybeSingle();
    autoSettle = Boolean((appRow as { auto_waive_fee?: boolean } | null)?.auto_waive_fee);
  }
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: autoSettle ? 'settled' : 'paid_fee_due',
    settlement_rail: 'btc',
    btc_txid: check.txid,
    btc_confirmations: check.confirmations,
    payer: 'human',
    ...(autoSettle ? { fee_paid_at: now, fee_waived_at: now, fee_waived_by: 'saas_auto' } : {}),
  };
  const { data: updated, error: upErr } = await db()
    .from('invoices')
    .update(patch)
    .eq('id', row.id)
    .in('status', ['sent', 'overdue'])
    .select('id');
  if (upErr && isUnique(upErr)) throw new DalError(409, 'Bitcoin transaction already used for another invoice');
  if (upErr) dbFail(upErr);
  if (Array.isArray(updated) && updated.length === 1 && br.app_id) {
    await dispatchSaasWebhook({
      type: 'checkout.session.completed',
      invoiceId: row.id,
      eventRef: check.txid,
      settlementRail: 'btc',
      amountTotalUsd: amounts.total,
      externalRef: check.txid,
    });
  }
  return check;
}

/**
 * Record an XLS-56 atomic Batch settlement (principal + platform fee in one validated tx).
 * Transitions sent/overdue -> settled directly and records both payment_tx_hash and fee_tx_hash.
 */
export async function markInvoiceBatchSettled(
  id: string,
  txid: string,
  feeAsset: 'RLUSD' | 'XRP',
): Promise<boolean> {
  const now = new Date().toISOString();
  const fullPatch: Record<string, unknown> = {
    status: 'settled',
    payment_tx_hash: txid,
    fee_tx_hash: txid,
    fee_paid_at: now,
    fee_asset: feeAsset,
    settlement_rail: feeAsset === 'XRP' ? 'xrpl_xrp' : 'xrpl_rlusd',
    payer: 'human',
  };
  const run = (patch: Record<string, unknown>) =>
    db().from('invoices').update(patch).eq('id', id).in('status', ['sent', 'overdue']).select('id');

  let { data, error } = await run(fullPatch);
  if (error && isMissingCol(error)) {
    ({ data, error } = await run({
      status: 'settled',
      payment_tx_hash: txid,
      fee_tx_hash: txid,
      fee_paid_at: now,
    }));
  }
  if (error && isMissingCol(error)) ({ data, error } = await run({ status: 'settled' }));
  if (error && isUnique(error)) throw new DalError(409, 'Transaction already used for another invoice');
  if (error) dbFail(error);

  const won = Array.isArray(data) && data.length === 1;
  if (won) {
    try {
      const { data: meta } = await db().from('invoices').select('app_id, total').eq('id', id).maybeSingle();
      const appId = (meta as { app_id?: string | null } | null)?.app_id;
      if (appId) {
        await dispatchSaasWebhook({
          type: 'checkout.session.completed',
          invoiceId: id,
          eventRef: txid,
          settlementRail: feeAsset === 'XRP' ? 'xrpl_xrp' : 'xrpl_rlusd',
          amountTotalUsd: Number((meta as { total?: number } | null)?.total ?? 0),
          externalRef: txid,
        });
      }
    } catch {
      // Non-fatal: webhook_deliveries handles retries if needed.
    }
  }
  return won;
}

/** Fee already paid? settled status, or fee_paid_at set (column from 0003; missing -> status only). */
/** Current payment_tx_hash for an invoice (null if unset/unreadable). Used to confirm who won a race. */
export async function getPaymentTxHash(id: string): Promise<string | null> {
  const { data, error } = await db().from('invoices').select('payment_tx_hash').eq('id', id).maybeSingle();
  if (error) return null;
  const h = (data as { payment_tx_hash?: string | null } | null)?.payment_tx_hash;
  return h ? String(h).toUpperCase() : null;
}

export async function isFeePaid(id: string, status?: string | null): Promise<boolean> {
  const s = String(status || '').toLowerCase();
  if (s === 'settled') return true;
  const { data, error } = await db().from('invoices').select('fee_paid_at').eq('id', id).maybeSingle();
  if (error) {
    if (isMissingCol(error)) return false;
    dbFail(error);
  }
  return Boolean((data as { fee_paid_at?: string | null } | null)?.fee_paid_at);
}

/**
 * Server-verified fee payment for the session owner: status -> settled (minted stays minted),
 * fee_paid_at + fee_tx_hash (UNIQUE) set. Optional columns are skipped if 0003 isn't applied yet.
 */
export async function markFeePaidVerified(wallet: string, row: InvoiceRow, txid: string, feeAsset?: 'RLUSD' | 'XRP'): Promise<void> {
  const s = String(row.status || '').toLowerCase();
  const core: Record<string, unknown> = s === 'minted' ? {} : { status: 'settled' };
  const optional = { fee_paid_at: new Date().toISOString(), fee_tx_hash: txid };
  const run = (patch: Record<string, unknown>) =>
    db().from('invoices').update(patch).eq('id', row.id).eq('wallet_address', wallet).select('id');
  // fee_asset (0009, optional): record which asset paid. Without the column, fall back to the old patch.
  let { data, error } = await run(feeAsset ? { ...core, ...optional, fee_asset: feeAsset } : { ...core, ...optional });
  if (feeAsset && error && isMissingCol(error)) ({ data, error } = await run({ ...core, ...optional }));
  if (error && isMissingCol(error)) {
    if (Object.keys(core).length === 0) return; // minted, columns missing: nothing to record until 0003
    ({ data, error } = await run(core));
  }
  if (error && isUnique(error)) throw new DalError(409, 'Transaction already used for another fee');
  if (error) dbFail(error);
  if (!Array.isArray(data) || data.length === 0) throw new DalError(404, 'Invoice not found');
}

/**
 * Admin fee waiver (route checks ADMIN_WALLETS). Only when the fee is owed and unpaid; already
 * paid -> 409. Records fee_paid_at + fee_waived_at + fee_waived_by (0010) and moves to settled
 * (minted stays minted), conditional on fee_paid_at still null. Without 0010 -> 503 (nothing written).
 */
export async function waiveFee(wallet: string, row: InvoiceRow): Promise<void> {
  if (await isFeePaid(row.id, row.status)) throw new DalError(409, 'The platform fee is already paid');
  if (!isFeePayableStatus(row.status)) throw new DalError(409, 'No platform fee is due on this invoice');
  const now = new Date().toISOString();
  const s = String(row.status || '').toLowerCase();
  const patch: Record<string, unknown> = {
    ...(s === 'minted' ? {} : { status: 'settled' }),
    fee_paid_at: now,
    fee_waived_at: now,
    fee_waived_by: wallet,
  };
  const { data, error } = await db()
    .from('invoices')
    .update(patch)
    .eq('id', row.id)
    .eq('wallet_address', wallet)
    .is('fee_paid_at', null)
    .select('id');
  if (error && isMissingCol(error)) throw new DalError(503, 'Fee waivers need database migration 0010');
  if (error) dbFail(error);
  if (!Array.isArray(data) || data.length === 0) throw new DalError(409, 'The platform fee is already paid');
}
