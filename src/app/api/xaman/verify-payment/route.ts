import { NextRequest, NextResponse } from 'next/server';
import { getXumm } from '@/lib/xaman.server';
import { assertSameOrigin } from '@/lib/session';
import { errorStatus } from '@/lib/dal/core';
import { getPayableInvoice, markInvoicePaidVerified } from '@/lib/dal/invoices';
import { invoiceQuote } from '@/lib/dal/pay-math';
import { deliveredIsXrp, isDestinationTag, creationFloorMs, txidFromPayload, verifyLedgerTx } from '@/lib/dal/verify-payload';
import { fetchLedgerTx } from '@/lib/xrpl-tx';
import { AuthStoreUnavailable, clientIp, consumeAttempt } from '@/lib/auth-store';
import { getXrpUsd } from '@/lib/xrp-price';

/**
 * Body: { uuid, invoiceId }. Gets the txid from the Xaman payload, then verifies the VALIDATED
 * XRPL transaction (tesSUCCESS, Payment, stored destination, meta.delivered_amount, invoice memo).
 * Only then: sent/overdue -> paid_fee_due + payment_tx_hash. Not validated yet -> 202, no change.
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
      row = await getPayableInvoice(invoiceId, body?.payToken);
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || 'Invoice not found' }, { status: errorStatus(e) });
    }
    const quote = invoiceQuote(row);
    if (!quote.ok) {
      return NextResponse.json({ paid: false, status: row.status ?? null, error: quote.error }, { status: 409 });
    }

    const x = txidFromPayload((await getXumm().payload.get(uuid)) as any);
    if (!x.ok) return NextResponse.json({ paid: false, pending: !!x.pending, reason: x.reason }, { status: x.pending ? 202 : 422 });

    const ledger = await fetchLedgerTx(x.txid);
    const v = verifyLedgerTx(ledger, {
      txid: x.txid,
      invoiceId: String(row.id),
      destination: quote.destination,
      usd: quote.total,
      xrpUsd: deliveredIsXrp(ledger) ? await getXrpUsd() : null,
      memoType: 'ursadefi-invoice',
      // Match by memo OR the invoice's DestinationTag (0008).
      destinationTag: isDestinationTag(Number(row.destination_tag)) ? Number(row.destination_tag) : null,
      // Tag-only matches must be on/after invoice creation (memo matches unaffected).
      notBeforeMs: creationFloorMs((row as { created_at?: unknown }).created_at) ?? Date.now(),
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
