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
