import { NextResponse } from 'next/server';
import { assertSameOrigin, OriginError, readSessionCookie, destroySession } from '@/lib/session';
import { AuthStoreUnavailable, revokeSession } from '@/lib/auth-store';

export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
  } catch (e) {
    if (e instanceof OriginError) return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: noStore });
    throw e;
  }
  const s = await readSessionCookie();
  let revoked = true;
  if (s) {
    try {
      await revokeSession(s.sid);
    } catch (e) {
      if (!(e instanceof AuthStoreUnavailable)) throw e;
      revoked = false;
    }
  }
  await destroySession(); // always clear the cookie, even if the DB write failed
  return NextResponse.json({ ok: true, revoked }, { status: revoked ? 200 : 503, headers: noStore });
}
