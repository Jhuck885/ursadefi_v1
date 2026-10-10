import type { Invoice } from '@/types';
import { api } from '@/lib/data-client';

type ListFn = () => Promise<{ data: any[] | null }>;

/**
 * Fill the receiving address + destination tag for printing. When the owner's server row is
 * found, its pair wins (address and tag must belong together); otherwise the client copy is kept.
 */
export async function withServerTag(inv: Invoice, list: ListFn = api.listInvoices): Promise<Invoice> {
  const t = Number(inv.destination_tag);
  if (Number.isInteger(t) && t >= 1 && t <= 4294967295 && inv.receiver) return inv;
  if (!inv.id || String(inv.id).startsWith('PREVIEW-')) return inv;
  try {
    const rows = (await list()).data;
    const row = Array.isArray(rows) ? rows.find((r: any) => r?.id === inv.id) : null;
    if (!row) return inv;
    return { ...inv, receiver: row.receiver || inv.receiver || '', destination_tag: row.destination_tag ?? null };
  } catch {
    return inv;
  }
}
