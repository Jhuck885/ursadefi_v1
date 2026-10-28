import { NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/session';
import { errorStatus } from '@/lib/dal/core';
import { getPayerView } from '@/lib/dal/invoices';
import { AuthStoreUnavailable, PAY_VIEW_LIMIT, PAY_VIEW_PREFIX, clientIp, consumeAttempt } from '@/lib/auth-store';
import { getXrpQuoteEligibility } from '@/lib/xrp-price';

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
    // Own looser limit (60 / 10 min, 10-min lockout) and key prefix, separate from sign-in/pay.
    const rl = await consumeAttempt(`${PAY_VIEW_PREFIX}${clientIp(request)}`, PAY_VIEW_LIMIT);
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
    // Fail closed: any eligibility / RPC error → XRP hidden (RLUSD-only UI).
    let xrpAvailable = false;
    try {
      if (invoice.payable && invoice.total && invoice.total > 0) {
        const elig = await getXrpQuoteEligibility(invoice.total);
        xrpAvailable = elig.ok;
      }
    } catch {
      xrpAvailable = false;
    }
    return NextResponse.json({ invoice: { ...invoice, xrpAvailable } }, { headers });
  } catch (e) {
    const status = errorStatus(e);
    return NextResponse.json({ error: status === 404 ? 'Invoice not found' : 'Temporarily unavailable' }, { status: status === 500 ? 503 : status, headers });
  }
}
