import { NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/session';
import { errorStatus } from '@/lib/dal/core';
import { verifyBtcPayment } from '@/lib/dal/invoices';
import { AuthStoreUnavailable, PAY_CHECK_LIMIT, PAY_CHECK_PREFIX, clientIp, consumeAttempt } from '@/lib/auth-store';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

/** POST { invoiceId, token }: check Mempool/Blockstream for confirmed BTC settlement on this invoice's address. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
  } catch (e) {
    return NextResponse.json({ error: 'Forbidden' }, { status: errorStatus(e), headers });
  }
  const body = await request.json().catch(() => ({}));
  const invoiceId = String(body?.invoiceId || '').slice(0, 128);
  const token = String(body?.token || '');
  if (!invoiceId || !token) return NextResponse.json({ error: 'Invoice not found' }, { status: 404, headers });

  try {
    const rl = await consumeAttempt(`${PAY_CHECK_PREFIX}btc:${clientIp(request)}:${invoiceId}`, PAY_CHECK_LIMIT);
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'Too many checks. Try again later.' },
        { status: 429, headers: { ...headers, 'Retry-After': String(rl.retryAfterSec) } },
      );
    }
    const result = await verifyBtcPayment(invoiceId, token);
    return NextResponse.json(result, { headers });
  } catch (e) {
    if (e instanceof AuthStoreUnavailable) {
      return NextResponse.json({ error: 'Temporarily unavailable' }, { status: 503, headers });
    }
    const status = errorStatus(e);
    return NextResponse.json({ error: (e as Error)?.message || 'Bitcoin check failed' }, { status, headers });
  }
}
