import type { Invoice } from '@/types';
import { api } from '@/lib/data-client';

type ListFn = () => Promise<{ data: any[] | null }>;

/**
 * Fill the receiving address + destination tag for printing. When the owner's server row is
 * found, its pair always wins (address and tag must belong together); otherwise the client copy is kept.
 */
export async function withServerTag(inv: Invoice, list: ListFn = api.listInvoices): Promise<Invoice> {
  if (!inv.id || String(inv.id).startsWith('PREVIEW-')) return inv;
  try {
    const rows = (await list()).data;
    const row = Array.isArray(rows) ? rows.find((r: any) => r?.id === inv.id) : null;
    if (!row) return inv;
    const out: Invoice = { ...inv, receiver: row.receiver || inv.receiver || '', destination_tag: row.destination_tag ?? null };
    // The printed (and QR) total is the server's stored total; the service/fee split is derived from it
    // (total = subtotal + 1%), so the print can never show an amount the pay check wouldn't accept.
    const t = Number(row.total);
    if (Number.isFinite(t) && t > 0) {
      const total = Math.round(t * 100) / 100;
      const local = Number(inv.total);
      const sameTotal = Number.isFinite(local) && Math.round(local * 100) === Math.round(total * 100);
      out.total = total;
      if (!sameTotal || typeof inv.subtotal !== 'number' || typeof inv.platformFee !== 'number') {
        const subtotal = Math.round((total / 1.01) * 100) / 100;
        out.subtotal = subtotal;
        out.platformFee = Math.round((total - subtotal) * 100) / 100;
      }
      (out as Invoice & { serverTotal?: boolean }).serverTotal = true;
    }
    return out;
  } catch {
    return inv;
  }
}
