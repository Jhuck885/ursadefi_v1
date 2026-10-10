import { dalRoute, jsonBody } from '@/lib/dal/route';
import { getMyProfile, upsertMyProfile } from '@/lib/dal/profile';

export const dynamic = 'force-dynamic';
export const GET = (r: Request) => dalRoute(r, false, () => getMyProfile());
export const PUT = (r: Request) => dalRoute(r, true, async () => upsertMyProfile(await jsonBody(r)));
