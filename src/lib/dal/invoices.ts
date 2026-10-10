import 'server-only';
import { DalError, db, requireWallet } from './core';
import type { InvoiceRow } from './pay-math';

const COLS = 'id, wallet_address, items, total, xrp_amount, receiver, status';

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

/**
 * Invoice as seen by a payer (the client paying it, usually not signed in).
 * Read by id only; returns just the fields needed to build the payment.
 */
export async function getPayableInvoice(id: unknown): Promise<InvoiceRow> {
  const { data, error } = await db().from('invoices').select(COLS).eq('id', cleanId(id)).maybeSingle();
  if (error) dbFail(error);
  if (!data) throw new DalError(404, 'Invoice not found');
  return data as InvoiceRow;
}

// ---------------------------------------------------------------------------
// Owner-scoped invoice CRUD (PR B). Every query filters on the session wallet.
// ---------------------------------------------------------------------------
import { checkAmounts } from './pay-math';
import { canOwnerTransition } from './transitions';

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

/** Insert a new draft owned by the session wallet. Amounts are validated server-side. */
export async function createMyInvoice(input: Record<string, any>): Promise<{ id: string }> {
  const wallet = await requireWallet();
  const id = cleanId(input?.id);
  if (!/^INV-[A-Za-z0-9-]{6,80}$/.test(id)) throw new DalError(400, 'Invalid invoice id');
  const items = Array.isArray(input?.items)
    ? input.items.slice(0, 50).map((i: any) => ({ desc: str(i?.desc, 500) ?? '', qty: Number(i?.qty ?? 1), price: Number(i?.price) }))
    : [];
  const receiver = String(input?.receiver || '').trim();
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(receiver)) throw new DalError(400, 'Invalid receiver address');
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
  const { error } = await db().from('invoices').insert([row]);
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
  if (error && MISSING_COL.has((error as { code?: string }).code ?? '') && Object.keys(optional).length) {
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
  const optional: Record<string, unknown> = {};
  if (to === 'minted') {
    optional.nftoken_id = str(input?.nftoken_id, 128);
    optional.xrpl_tx_hash = str(input?.xrpl_tx_hash, 128);
  }
  const core: Record<string, unknown> = { status: to };
  if (to === 'burned') core.nftoken_id = null;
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

/**
 * Server-verified client payment: sent/overdue -> paid_fee_due, storing payment_tx_hash
 * (UNIQUE after 0003, so a txid can't settle two invoices). Tolerates the column missing.
 * No session needed (payer).
 */
export async function markInvoicePaidVerified(id: string, txid: string): Promise<boolean> {
  const run = (patch: Record<string, unknown>) =>
    db().from('invoices').update(patch).eq('id', id).in('status', ['sent', 'overdue']).select('id');
  let { data, error } = await run({ status: 'paid_fee_due', payment_tx_hash: txid });
  if (error && isMissingCol(error)) ({ data, error } = await run({ status: 'paid_fee_due' }));
  if (error && isUnique(error)) throw new DalError(409, 'Transaction already used for another invoice');
  if (error) dbFail(error);
  return Array.isArray(data) && data.length === 1;
}

/** Fee already paid? settled status, or fee_paid_at set (column from 0003; missing -> status only). */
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
export async function markFeePaidVerified(wallet: string, row: InvoiceRow, txid: string): Promise<void> {
  const s = String(row.status || '').toLowerCase();
  const core: Record<string, unknown> = s === 'minted' ? {} : { status: 'settled' };
  const optional = { fee_paid_at: new Date().toISOString(), fee_tx_hash: txid };
  const run = (patch: Record<string, unknown>) =>
    db().from('invoices').update(patch).eq('id', row.id).eq('wallet_address', wallet).select('id');
  let { data, error } = await run({ ...core, ...optional });
  if (error && isMissingCol(error)) {
    if (Object.keys(core).length === 0) return; // minted, columns missing: nothing to record until 0003
    ({ data, error } = await run(core));
  }
  if (error && isUnique(error)) throw new DalError(409, 'Transaction already used for another fee');
  if (error) dbFail(error);
  if (!Array.isArray(data) || data.length === 0) throw new DalError(404, 'Invoice not found');
}
