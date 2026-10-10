import { NextResponse } from 'next/server';
import { assertSameOrigin, OriginError, readSession, destroySession } from '@/lib/session';
import { AuthStoreUnavailable, revokeAllSessions } from '@/lib/auth-store';

export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'no-store' };

/** R2 "Log out everywhere": revokes every session for the signed-in wallet, then clears this cookie. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
  } catch (e) {
    if (e instanceof OriginError) return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: noStore });
    throw e;
  }
  const s = await readSession();
  if (!s) return NextResponse.json({ error: 'Not signed in' }, { status: 401, headers: noStore });
  try {
    const revoked = await revokeAllSessions(s.wallet);
    await destroySession();
    return NextResponse.json({ ok: true, revoked }, { headers: noStore });
  } catch (e) {
    if (e instanceof AuthStoreUnavailable) {
      return NextResponse.json({ error: 'Temporarily unavailable' }, { status: 503, headers: noStore });
    }
    throw e;
  }
}
