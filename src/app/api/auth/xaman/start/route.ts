import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { assertSameOrigin, OriginError, setNonceCookie, XAMAN_NONCE_TTL_SECONDS } from '@/lib/session';
import { AuthStoreUnavailable, clientIp, consumeAttempt } from '@/lib/auth-store';
import { getXumm } from '@/lib/xaman.server';

export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const rl = await consumeAttempt(`xaman-start:${clientIp(request)}`);
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'Too many sign-in attempts. Try again later.' },
        { status: 429, headers: { ...noStore, 'Retry-After': String(rl.retryAfterSec) } },
      );
    }
    const id = randomUUID();
    const created = await getXumm().payload.create({
      txjson: { TransactionType: 'SignIn' },
      options: { submit: false, expire: Math.floor(XAMAN_NONCE_TTL_SECONDS / 60) },
      custom_meta: { identifier: id },
    });
    if (!created?.uuid) {
      return NextResponse.json({ error: 'Could not start Xaman sign-in' }, { status: 502, headers: noStore });
    }
    await setNonceCookie(created.uuid, id);
    return NextResponse.json(
      { uuid: created.uuid, qr: created.refs.qr_png, next: created.next.always },
      { headers: noStore },
    );
  } catch (e) {
    if (e instanceof OriginError) return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: noStore });
    if (e instanceof AuthStoreUnavailable) {
      return NextResponse.json({ error: 'Sign-in is temporarily unavailable' }, { status: 503, headers: noStore });
    }
    console.error('[auth/xaman/start] failed:', (e as Error)?.name);
    return NextResponse.json({ error: 'Could not start Xaman sign-in' }, { status: 502, headers: noStore });
  }
}
