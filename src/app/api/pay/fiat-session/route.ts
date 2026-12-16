import { NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/session';
import { db, errorStatus } from '@/lib/dal/core';
import { getPayableInvoice } from '@/lib/dal/invoices';
import { checkAmounts, invoiceQuote } from '@/lib/dal/pay-math';
import { AuthStoreUnavailable, clientIp, consumeAttempt } from '@/lib/auth-store';
import { createStripeCheckoutSession } from '@/lib/saas/stripe';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

/**
 * POST { invoiceId, token, method?: 'all' | 'ach' | 'card' }
 * Starts a native USD Stripe Checkout session (Cards, Apple Pay, ACH Direct Debit) for an
 * unpaid, non-expired invoice. Token-scoped (constant-time check); rate limited per IP+invoice.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
  } catch (e) {
    return NextResponse.json({ error: 'Forbidden' }, { status: errorStatus(e), headers });
  }

  const body = await request.json().catch(() => ({}));
  const invoiceId = String(body?.invoiceId || '').slice(0, 128);
  const token = String(body?.token || '');
  if (!invoiceId || !token) {
    return NextResponse.json({ error: 'Invoice not found' }, { status: 404, headers });
  }

  try {
    const rl = await consumeAttempt(`fiat-session:${clientIp(request)}:${invoiceId}`);
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'Too many attempts. Try again later.' },
        { status: 429, headers: { ...headers, 'Retry-After': String(rl.retryAfterSec) } },
      );
    }

    const row = await getPayableInvoice(invoiceId, token);
    const quote = invoiceQuote(row);
    if (!quote.ok) {
      return NextResponse.json({ error: quote.error }, { status: quote.status ?? 409, headers });
    }
    const amounts = checkAmounts(row);
    if (!amounts.ok) {
      return NextResponse.json({ error: amounts.error }, { status: 400, headers });
    }

    let description = `Invoice ${row.id}`;
    let customSuccess: string | null = null;
    let customCancel: string | null = null;
    let customerEmail: string | null = null;
    try {
      const { data: extra } = await db()
        .from('invoices')
        .select('description, success_url, cancel_url, to_name')
        .eq('id', row.id)
        .maybeSingle();
      if (extra) {
        const ex = extra as Record<string, any>;
        if (ex.description) description = String(ex.description);
        if (ex.success_url && /^https?:\/\//i.test(String(ex.success_url))) customSuccess = String(ex.success_url);
        if (ex.cancel_url && /^https?:\/\//i.test(String(ex.cancel_url))) customCancel = String(ex.cancel_url);
        if (ex.to_name && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(ex.to_name))) customerEmail = String(ex.to_name);
      }
    } catch {
      // Optional columns if 0014 not applied yet
    }

    const origin = new URL(request.url).origin;
    const payPageBase = `${origin}/pay/${encodeURIComponent(row.id)}`;
    const successUrl = customSuccess || `${payPageBase}?fiat=success#t=${encodeURIComponent(token)}`;
    const cancelUrl = customCancel || `${payPageBase}?fiat=canceled#t=${encodeURIComponent(token)}`;
    const method = body?.method === 'ach' || body?.method === 'card' ? body.method : 'all';

    const session = await createStripeCheckoutSession({
      invoiceId: row.id,
      totalCents: amounts.totalCents,
      description,
      successUrl,
      cancelUrl,
      customerEmail,
      preferredMethod: method,
    });

    return NextResponse.json({ url: session.url, sessionId: session.id }, { headers });
  } catch (e) {
    if (e instanceof AuthStoreUnavailable) {
      return NextResponse.json({ error: 'Temporarily unavailable' }, { status: 503, headers });
    }
    const status = errorStatus(e);
    return NextResponse.json(
      { error: status === 500 ? 'Could not start fiat checkout' : (e as Error)?.message || 'Error' },
      { status, headers },
    );
  }
}
