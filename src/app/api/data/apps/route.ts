import { dalRoute, jsonBody } from '@/lib/dal/route';
import { createMySaasApp, listMySaasApps, rotateMySaasAppKey, updateMySaasApp } from '@/lib/saas/apps';

export const dynamic = 'force-dynamic';

export const GET = (r: Request) => dalRoute(r, false, () => listMySaasApps());
export const POST = (r: Request) => dalRoute(r, true, async () => createMySaasApp(await jsonBody(r)));
export const PATCH = (r: Request) =>
  dalRoute(r, true, async () => {
    const body = await jsonBody(r);
    return updateMySaasApp(body.id, body);
  });
export const PUT = (r: Request) =>
  dalRoute(r, true, async () => {
    const body = await jsonBody(r);
    return rotateMySaasAppKey(body.id);
  });
