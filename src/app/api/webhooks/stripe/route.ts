import { NextResponse } from 'next/server';
import { serverEnv } from '@/lib/env.server';
import { errorStatus } from '@/lib/dal/core';
import { markInvoiceFiatPaid, markInvoiceFiatReversed } from '@/lib/dal/invoices';
import { verifyStripeSignature } from '@/lib/saas/crypto';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

/**
 * Stripe webhook receiver for native USD Card / Apple Pay / ACH Direct Debit settlements.
 * Verifies `Stripe-Signature` in constant time against raw request body.
 */
export async function POST(request: Request) {
  if (!serverEnv.isStripeConfigured()) {
    return NextResponse.json({ error: 'Stripe webhook not configured' }, { status: 503, headers });
  }

  const rawBody = await request.text();
  const sigHeader = request.headers.get('stripe-signature');
  const secret = serverEnv.stripeWebhookSecret();

  if (!verifyStripeSignature(rawBody, sigHeader, secret)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400, headers });
  }

  let event: { id?: string; type?: string; data?: { object?: Record<string, unknown> } };
  try {
    event = JSON.parse(rawBody) as { id?: string; type?: string; data?: { object?: Record<string, unknown> } };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400, headers });
  }

  const type = String(event?.type || '');
  const obj = (event?.data?.object ?? {}) as {
    id?: string;
    payment_status?: string;
    client_reference_id?: string;
    metadata?: { invoice_id?: string };
    payment_intent?: string;
    amount_total?: number;
    currency?: string;
    payment_method_types?: string[];
    refunded?: boolean;
  };

  try {
    if (type === 'checkout.session.completed' || type === 'checkout.session.async_payment_succeeded') {
      // For ACH Direct Debit, payment_status is 'unpaid' on initial checkout.session.completed
      // and becomes 'paid' on checkout.session.async_payment_succeeded. Only settle when paid.
      if (obj?.payment_status !== 'paid') {
        return NextResponse.json({ received: true, awaiting_settlement: true }, { headers });
      }
      const invoiceId = String(obj?.client_reference_id || obj?.metadata?.invoice_id || '').trim();
      const sessionId = String(obj?.id || '').trim();
      const paymentIntentId = obj?.payment_intent ? String(obj.payment_intent) : null;
      const amountTotalCents = Number(obj?.amount_total);
      const currency = String(obj?.currency || '').toLowerCase();

      if (!invoiceId || !sessionId || currency !== 'usd' || !Number.isSafeInteger(amountTotalCents)) {
        return NextResponse.json({ error: 'Invalid checkout session payload' }, { status: 400, headers });
      }

      const methodTypes: string[] = Array.isArray(obj?.payment_method_types) ? obj.payment_method_types : [];
      const rail: 'fiat_card' | 'fiat_ach' =
        methodTypes.length === 1 && methodTypes[0] === 'us_bank_account' ? 'fiat_ach' : 'fiat_card';

      await markInvoiceFiatPaid({
        invoiceId,
        sessionId,
        paymentIntentId,
        rail,
        amountTotalCents,
      });
    } else if (type === 'charge.refunded') {
      const pi = String(obj?.payment_intent || '').trim();
      if (pi && obj?.refunded === true) {
        await markInvoiceFiatReversed({
          paymentIntentId: pi,
          kind: 'refunded',
          eventRef: String(event?.id || obj?.id || pi),
        });
      }
    } else if (type === 'charge.dispute.created') {
      const pi = String(obj?.payment_intent || '').trim();
      if (pi) {
        await markInvoiceFiatReversed({
          paymentIntentId: pi,
          kind: 'disputed',
          eventRef: String(event?.id || obj?.id || pi),
        });
      }
    }

    return NextResponse.json({ received: true }, { headers });
  } catch (e) {
    const status = errorStatus(e);
    console.error('[webhooks/stripe]', (e as Error)?.message);
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: status >= 500 ? 500 : status, headers });
  }
}
