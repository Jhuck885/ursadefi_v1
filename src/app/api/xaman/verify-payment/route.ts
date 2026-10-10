import { NextRequest, NextResponse } from 'next/server';
import { XummSdk } from 'xumm-sdk';
import { assertSameOrigin } from '@/lib/session';
import { errorStatus } from '@/lib/dal/core';
import { getPayableInvoice, markInvoicePaidVerified } from '@/lib/dal/invoices';
import { invoiceQuote } from '@/lib/dal/pay-math';
import { verifyPaymentPayload } from '@/lib/dal/verify-payload';
import { AuthStoreUnavailable, clientIp, consumeAttempt } from '@/lib/auth-store';
import { getXrpUsd } from '@/lib/xrp-price';

const xumm = new XummSdk(process.env.XUMM_API_KEY!, process.env.XUMM_API_SECRET!);

/**
 * Body: { uuid, invoiceId }. Reads the Xaman payload server-side and marks the invoice
 * paid (paid_fee_due) only if it is a successful Payment of the stored amount to the stored
 * destination, tagged for this invoice. The browser never sets paid status.
 */
export async function POST(request: NextRequest) {
  try {
    try {
      assertSameOrigin(request);
    } catch (e) {
      return NextResponse.json({ error: 'Forbidden' }, { status: errorStatus(e) });
    }
    const body = await request.json().catch(() => ({}));
    const uuid = String(body?.uuid || '');
    const invoiceId = String(body?.invoiceId || '').slice(0, 128);
    if (!/^[0-9a-f-]{36}$/i.test(uuid) || !invoiceId) {
      return NextResponse.json({ error: 'Missing uuid or invoice id' }, { status: 400 });
    }
    const rl = await consumeAttempt(`verify-payment:${clientIp(request)}:${invoiceId}`);
    if (!rl.ok) return NextResponse.json({ error: 'Too many attempts' }, { status: 429 });

    let row;
    try {
      row = await getPayableInvoice(invoiceId);
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || 'Invoice not found' }, { status: errorStatus(e) });
    }
    const quote = invoiceQuote(row);
    if (!quote.ok) {
      // Already paid (or otherwise not payable): report state, change nothing.
      return NextResponse.json({ paid: false, status: row.status ?? null, error: quote.error }, { status: 409 });
    }
    const payload = (await xumm.payload.get(uuid)) as any;
    const v = verifyPaymentPayload(payload, {
      invoiceId: String(row.id),
      destination: quote.destination,
      usd: quote.total,
      xrpUsd: typeof payload?.payload?.request_json?.Amount === 'string' ? await getXrpUsd() : null,
      memoType: 'ursadefi-invoice',
    });
    if (!v.ok) {
      return NextResponse.json({ paid: false, pending: !!v.pending, reason: v.reason }, { status: v.pending ? 202 : 422 });
    }
    const updated = await markInvoicePaidVerified(String(row.id), v.txid);
    return NextResponse.json({ paid: true, updated, txid: v.txid, status: 'paid_fee_due' });
  } catch (error) {
    if (error instanceof AuthStoreUnavailable) return NextResponse.json({ error: 'Temporarily unavailable' }, { status: 503 });
    if (errorStatus(error) !== 500) return NextResponse.json({ error: (error as Error).message }, { status: errorStatus(error) });
    console.error('verify-payment error:', error);
    return NextResponse.json({ error: 'Failed to verify payment' }, { status: 500 });
  }
}
