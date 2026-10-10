import { NextResponse } from 'next/server';
import {
  assertSameOrigin,
  OriginError,
  readNonceCookie,
  clearNonceCookie,
  readSessionCookie,
  createSession,
  destroySession,
} from '@/lib/session';
import { AuthStoreUnavailable, claimSigninUuid, insertSession, revokeSession } from '@/lib/auth-store';
import { getXumm, checkSignInPayload } from '@/lib/xaman.server';

export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await request.json().catch(() => null);
    const uuid = typeof body?.uuid === 'string' ? body.uuid : '';
    const nonce = await readNonceCookie();
    if (!UUID_RE.test(uuid) || !nonce || nonce.uuid !== uuid) {
      return NextResponse.json({ error: 'Sign-in request does not match this browser' }, { status: 400, headers: noStore });
    }

    const payload = await getXumm().payload.get(uuid);
    const result = checkSignInPayload(payload, uuid, nonce.id);
    if (result.state === 'pending') return NextResponse.json({ status: 'pending' }, { headers: noStore });
    if (result.state === 'expired' || result.state === 'rejected') {
      await clearNonceCookie();
      return NextResponse.json({ status: result.state }, { status: result.state === 'expired' ? 410 : 401, headers: noStore });
    }

    // Single-use: a payload uuid can mint at most one session (replay guard, R1).
    if (!(await claimSigninUuid(uuid))) {
      await clearNonceCookie();
      return NextResponse.json({ status: 'rejected' }, { status: 401, headers: noStore });
    }

    // Success: rotate. Revoke any previous session, mint a fresh sid, persist it, clear nonce.
    const prev = await readSessionCookie();
    if (prev) await revokeSession(prev.sid);
    const s = await createSession(result.wallet);
    try {
      await insertSession(s.sid, s.wallet, s.exp);
    } catch (e) {
      await destroySession();
      throw e;
    }
    await clearNonceCookie();
    return NextResponse.json({ wallet: s.wallet }, { headers: noStore });
  } catch (e) {
    if (e instanceof OriginError) return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: noStore });
    if (e instanceof AuthStoreUnavailable) {
      return NextResponse.json({ error: 'Sign-in is temporarily unavailable' }, { status: 503, headers: noStore });
    }
    console.error('[auth/xaman/status] failed:', (e as Error)?.name);
    return NextResponse.json({ error: 'Could not check Xaman sign-in' }, { status: 502, headers: noStore });
  }
}
