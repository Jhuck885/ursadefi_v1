import { NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/session';
import { errorStatus } from '@/lib/dal/core';
import { assignOrRefreshBtcQuote } from '@/lib/dal/invoices';
import { AuthStoreUnavailable, clientIp, consumeAttempt } from '@/lib/auth-store';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

/** POST { invoiceId, token }: derive/return unique BIP84 BTC address + 15-min locked satoshi quote. */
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
    const rl = await consumeAttempt(`btc-quote:${clientIp(request)}:${invoiceId}`);
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'Too many requests. Try again later.' },
        { status: 429, headers: { ...headers, 'Retry-After': String(rl.retryAfterSec) } },
      );
    }
    const quote = await assignOrRefreshBtcQuote(invoiceId, token);
    return NextResponse.json(quote, { headers });
  } catch (e) {
    if (e instanceof AuthStoreUnavailable) {
      return NextResponse.json({ error: 'Temporarily unavailable' }, { status: 503, headers });
    }
    const status = errorStatus(e);
    return NextResponse.json({ error: (e as Error)?.message || 'Could not create BTC quote' }, { status, headers });
  }
}
