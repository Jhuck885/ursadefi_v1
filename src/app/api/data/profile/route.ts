import { dalRoute, jsonBody } from '@/lib/dal/route';
import { getMyProfile, upsertMyProfile } from '@/lib/dal/profile';
import { logRefusal } from '@/lib/dal/refusal-log';

export const dynamic = 'force-dynamic';
export const GET = (r: Request) => dalRoute(r, false, () => getMyProfile());
export const PUT = async (r: Request) => {
  const res = await dalRoute(r, true, async () => upsertMyProfile(await jsonBody(r)));
  logRefusal('PUT', res.status); // status code only
  return res;
};
