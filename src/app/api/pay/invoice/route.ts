import { NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/session';
import { errorStatus } from '@/lib/dal/core';
import { getPayerView } from '@/lib/dal/invoices';
import { AuthStoreUnavailable, clientIp, consumeAttempt } from '@/lib/auth-store';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' };

/**
 * Public payer view for /pay/[invoiceId]. The pay token comes in the POST body (the page reads it
 * from the URL fragment, which never reaches servers or logs). id + token must match (constant
 * time); anything else is 404. Rate limited per IP (fails closed). Never logs the body.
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
    // Per IP (not per invoice) so one client can't enumerate ids/tokens.
    const rl = await consumeAttempt(`pay-view:${clientIp(request)}`);
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'Too many attempts. Try again later.' },
        { status: 429, headers: { ...headers, 'Retry-After': String(rl.retryAfterSec) } },
      );
    }
  } catch (e) {
    if (e instanceof AuthStoreUnavailable) return NextResponse.json({ error: 'Temporarily unavailable' }, { status: 503, headers });
    throw e;
  }
  try {
    const invoice = await getPayerView(invoiceId, body?.token);
    return NextResponse.json({ invoice }, { headers });
  } catch (e) {
    const status = errorStatus(e);
    return NextResponse.json({ error: status === 404 ? 'Invoice not found' : 'Temporarily unavailable' }, { status: status === 500 ? 503 : status, headers });
  }
}
