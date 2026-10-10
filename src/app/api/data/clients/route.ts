import { dalRoute, jsonBody } from '@/lib/dal/route';
import { createMyClient, listMyClients } from '@/lib/dal/clients';

export const dynamic = 'force-dynamic';
export const GET = (r: Request) => dalRoute(r, false, () => listMyClients());
export const POST = (r: Request) => dalRoute(r, true, async () => createMyClient(await jsonBody(r)));
