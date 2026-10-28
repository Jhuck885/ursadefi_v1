import { NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/session';
import { errorStatus } from '@/lib/dal/core';
import { scanForTaggedPayment } from '@/lib/dal/tag-scan';
import { AuthStoreUnavailable, PAY_CHECK_LIMIT, PAY_CHECK_PREFIX, clientIp, consumeAttempt } from '@/lib/auth-store';

export const dynamic = 'force-dynamic';
// XRP payments are valued at their own ledger (historical reads, up to a few anchors).
export const maxDuration = 30;
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' };

/**
 * POST { invoiceId, token }: look for an exchange payment by DestinationTag (no Xaman txid).
 * Token-scoped (same id + pay_token check as the pay page; wrong -> 404). Rate limited per IP and
 * invoice (fails closed). Never logs the body.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
  } catch (e) {
    return NextResponse.json({ error: 'Forbidden' }, { status: errorStatus(e), headers });
  }
  const body = await request.json().catch(() => ({}));
  const invoiceId = String(body?.invoiceId || '').slice(0, 128);
  if (!invoiceId) return NextResponse.json({ error: 'Invoice not found' }, { status: 404, headers });
  try {
    const rl = await consumeAttempt(`${PAY_CHECK_PREFIX}${clientIp(request)}:${invoiceId}`, PAY_CHECK_LIMIT);
    if (!rl.ok) {
      return NextResponse.json({ error: 'Too many checks. Try again later.' }, { status: 429, headers: { ...headers, 'Retry-After': String(rl.retryAfterSec) } });
    }
  } catch (e) {
    if (e instanceof AuthStoreUnavailable) return NextResponse.json({ error: 'Temporarily unavailable' }, { status: 503, headers });
    throw e;
  }
  try {
    const r = await scanForTaggedPayment(invoiceId, body?.token);
    return NextResponse.json(r, { headers });
  } catch (e) {
    const status = errorStatus(e);
    if (status === 404) return NextResponse.json({ error: 'Invoice not found' }, { status, headers });
    if (status === 409 || status === 503) return NextResponse.json({ error: (e as Error).message }, { status, headers });
    console.error('pay-check error', (e as Error)?.message);
    return NextResponse.json({ error: 'Temporarily unavailable' }, { status: 503, headers });
  }
}
