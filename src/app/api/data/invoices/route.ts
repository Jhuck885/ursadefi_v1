import { dalRoute, jsonBody } from '@/lib/dal/route';
import { createMyInvoice, listMyInvoices } from '@/lib/dal/invoices';

export const dynamic = 'force-dynamic';
export const GET = (r: Request) => dalRoute(r, false, () => listMyInvoices());
export const POST = (r: Request) => dalRoute(r, true, async () => createMyInvoice(await jsonBody(r)));
