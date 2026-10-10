import { dalRoute, jsonBody } from '@/lib/dal/route';
import { deleteMyClient, updateMyClient } from '@/lib/dal/clients';

type Ctx = { params: Promise<{ id: string }> };
export const PATCH = (r: Request, c: Ctx) =>
  dalRoute(r, true, async () => updateMyClient((await c.params).id, await jsonBody(r)));
export const DELETE = (r: Request, c: Ctx) => dalRoute(r, true, async () => deleteMyClient((await c.params).id));
