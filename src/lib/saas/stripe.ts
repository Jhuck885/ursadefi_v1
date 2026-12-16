import 'server-only';
import { serverEnv } from '../env.server';
import { DalError } from '../dal/core';

export interface StripeCheckoutResult {
  id: string;
  url: string;
  paymentIntentId: string | null;
}

/**
 * Create a Stripe Checkout Session (Cards + Apple Pay + ACH Direct Debit) using raw REST API.
 * Keeps zero Stripe SDK dependencies and keeps UrsaDeFi in PCI SAQ-A scope.
 */
export async function createStripeCheckoutSession(params: {
  invoiceId: string;
  totalCents: number;
  description: string;
  successUrl: string;
  cancelUrl: string;
  customerEmail?: string | null;
  preferredMethod?: 'all' | 'ach' | 'card';
}): Promise<StripeCheckoutResult> {
  if (!serverEnv.isStripeConfigured()) {
    throw new DalError(503, 'Fiat checkout is not configured yet');
  }
  const secretKey = serverEnv.stripeSecretKey();
  if (!Number.isSafeInteger(params.totalCents) || params.totalCents < 50) {
    throw new DalError(400, 'Invalid USD amount');
  }

  const form = new URLSearchParams();
  form.set('mode', 'payment');
  form.set('client_reference_id', params.invoiceId);
  form.set('metadata[invoice_id]', params.invoiceId);
  form.set('payment_intent_data[metadata][invoice_id]', params.invoiceId);

  if (params.preferredMethod === 'ach') {
    form.set('payment_method_types[0]', 'us_bank_account');
  } else if (params.preferredMethod === 'card') {
    form.set('payment_method_types[0]', 'card');
  } else {
    form.set('payment_method_types[0]', 'us_bank_account');
    form.set('payment_method_types[1]', 'card');
  }

  form.set('line_items[0][price_data][currency]', 'usd');
  form.set('line_items[0][price_data][unit_amount]', String(params.totalCents));
  form.set('line_items[0][price_data][product_data][name]', params.description.slice(0, 120) || `Invoice ${params.invoiceId}`);
  form.set('line_items[0][quantity]', '1');
  form.set('success_url', params.successUrl);
  form.set('cancel_url', params.cancelUrl);
  if (params.customerEmail) form.set('customer_email', params.customerEmail);

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Idempotency-Key': `ursa_fiat_${params.invoiceId}_${params.totalCents}_${params.preferredMethod || 'all'}`,
    },
    body: form.toString(),
    signal: AbortSignal.timeout(10000),
  });

  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    url?: string;
    payment_intent?: string;
    error?: { message?: string };
  };
  if (!res.ok || !data?.id || !data?.url) {
    throw new DalError(502, data?.error?.message || 'Could not start fiat checkout session');
  }

  return {
    id: data.id,
    url: data.url,
    paymentIntentId: data.payment_intent || null,
  };
}
