import { dalRoute, jsonBody } from '@/lib/dal/route';
import { deleteMyInvoice, setMyInvoiceStatus } from '@/lib/dal/invoices';

type Ctx = { params: Promise<{ id: string }> };
export const PATCH = (r: Request, c: Ctx) =>
  dalRoute(r, true, async () => setMyInvoiceStatus((await c.params).id, await jsonBody(r)));
export const DELETE = (r: Request, c: Ctx) => dalRoute(r, true, async () => deleteMyInvoice((await c.params).id));
