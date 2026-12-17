import { NextRequest, NextResponse } from 'next/server';
import { getXumm } from '@/lib/xaman.server';
import { getAsset, toXrplAmount, isIssued, SETTLEMENT_ASSETS, type AssetId } from '@/lib/stablecoins';
import { getPayableInvoice } from '@/lib/dal/invoices';
import { isDestinationTag } from '@/lib/dal/verify-payload';
import { checkAmounts, invoiceQuote } from '@/lib/dal/pay-math';
import { makeXrpQuote, XRP_QUOTE_WINDOW_MIN, type InvoiceXrpQuote } from '@/lib/invoice-xrp-quote';
import { errorStatus } from '@/lib/dal/core';
import { assertSameOrigin } from '@/lib/session';
import { AuthStoreUnavailable, clientIp, consumeAttempt, hasRecentKey, markKey } from '@/lib/auth-store';
import { getXrpQuoteEligibility } from '@/lib/xrp-price';
import { XRP_UNAVAILABLE_MESSAGE, invoiceDrops } from '@/lib/invoice-xrp-quote';
import { PLATFORM_FEE_RECEIVER } from '@/lib/constants';
import { serverEnv } from '@/lib/env.server';
import { buildAtomicSplitBatchTx } from '@/lib/xrpl-batch';
import { readSession } from '@/lib/session';


/**
 * Xaman payload lifetime; also the window in which a second payload for the same invoice is refused.
 * Equal to the XRP quote window (5 min), so an expired XRP quote can be regenerated at a fresh price.
 */
export const PAY_PAYLOAD_EXPIRE_MIN = XRP_QUOTE_WINDOW_MIN;

/**
 * Create a Xaman Payment payload for XRP or an issued stablecoin.
 * Body: { invoiceId, assetId }. Amount and destination are loaded from the DB.
 */
export async function POST(request: NextRequest) {
  try {
    try {
      assertSameOrigin(request);
    } catch (e) {
      return NextResponse.json({ error: 'Forbidden' }, { status: errorStatus(e) });
    }
    const body = await request.json().catch(() => ({}));
    const assetId = String(body.assetId || 'RLUSD').toUpperCase() as AssetId;
    // VERT 2026-11-03: only RLUSD + XRP; refuse USDC/junk (do not silently map via getAsset).
    if (!(SETTLEMENT_ASSETS as readonly string[]).includes(assetId)) {
      return NextResponse.json(
        { error: 'USDC is no longer accepted. Pay with RLUSD (default) or XRP.' },
        { status: 422 },
      );
    }
    const invoiceIdIn = String(body.invoiceId || body.id || '').slice(0, 128);
    if (!invoiceIdIn) {
      return NextResponse.json({ error: 'Missing invoice id' }, { status: 400 });
    }

    // Postgres rate limit per IP + invoice (fails closed).
    const ip = clientIp(request);
    const rl = await consumeAttempt(`pay-invoice:${ip}:${invoiceIdIn}`);
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'Too many attempts. Try again later.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
      );
    }

    // Destination and amount come from the stored invoice, never the request body.
    let row;
    try {
      row = await getPayableInvoice(invoiceIdIn, body.payToken);
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || 'Invoice not found' }, { status: errorStatus(e) });
    }
    const quote = invoiceQuote(row);
    if (!quote.ok) {
      return NextResponse.json({ error: quote.error }, { status: quote.status ?? 400 });
    }
    const destination = quote.destination;
    const invoiceId = String(row.id);
    const asset = getAsset(assetId);

    let amount = quote.total;
    let xrpQuote: InvoiceXrpQuote | null = null;
    if (asset.id === 'XRP') {
      // Live quote locked for XRP_QUOTE_WINDOW_MIN: exact drops from the stored total, rounded up.
      // Refuse (RLUSD-only) when liquidity / depth / spread / slippage fail — fail closed on RPC error.
      const a = checkAmounts(row);
      if (!a.ok) return NextResponse.json({ error: a.error }, { status: 400 });
      const elig = await getXrpQuoteEligibility(quote.total);
      if (!elig.ok) {
        return NextResponse.json(
          { error: XRP_UNAVAILABLE_MESSAGE, xrpAvailable: false, reason: elig.reason },
          { status: 409 },
        );
      }
      xrpQuote = makeXrpQuote(invoiceId, a.totalCents, elig.price);
      if (!xrpQuote) {
        return NextResponse.json(
          { error: XRP_UNAVAILABLE_MESSAGE, xrpAvailable: false, reason: 'rpc_error' },
          { status: 409 },
        );
      }
      amount = xrpQuote.drops / 1e6;
    }

    // Double-pay guard: refuse while an unexpired payment payload for this invoice is open.
    const openKey = `pay-open:${invoiceId}`;
    if (await hasRecentKey(openKey, PAY_PAYLOAD_EXPIRE_MIN * 60)) {
      return NextResponse.json(
        { error: 'A payment request for this invoice is already open. Finish it in Xaman or try again in a few minutes.' },
        { status: 409 }
      );
    }

    const xrplAmount = toXrplAmount(asset.id, amount);
    const memoPayload = { invoiceId, asset: asset.symbol, amount };

    const canBatchSplit =
      (serverEnv.xrplBatchEnabled() || body?.atomicSplit === true) &&
      typeof PLATFORM_FEE_RECEIVER === 'string' &&
      /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(PLATFORM_FEE_RECEIVER) &&
      PLATFORM_FEE_RECEIVER !== destination &&
      quote.feeUsd > 0;

    let payload: any = null;
    let atomicSplit = false;

    if (canBatchSplit) {
      try {
        const sessionWallet = (await readSession().catch(() => null))?.wallet || '';
        const aCheck = checkAmounts(row);
        if (aCheck.ok) {
          let subtotalAmount: string | { currency: string; issuer: string; value: string };
          let feeAmount: string | { currency: string; issuer: string; value: string };
          let batchBlobExtras: Record<string, unknown> = {};

          if (asset.id === 'XRP' && xrpQuote) {
            const subDrops = invoiceDrops(aCheck.subtotalCents, xrpQuote.rate);
            if (!subDrops) throw new Error('Could not compute XRP subtotal drops');
            const fDrops = Math.max(1, xrpQuote.drops - subDrops);
            subtotalAmount = String(subDrops);
            feeAmount = String(fDrops);
            batchBlobExtras = { batchSplit: true, subtotalDrops: subDrops, feeDrops: fDrops };
          } else {
            subtotalAmount = toXrplAmount(asset.id, quote.subtotal) as { currency: string; issuer: string; value: string };
            feeAmount = toXrplAmount(asset.id, quote.feeUsd) as { currency: string; issuer: string; value: string };
          }

          const batchTx = buildAtomicSplitBatchTx({
            account: sessionWallet,
            invoiceId,
            sellerDestination: destination,
            destinationTag: isDestinationTag(Number(row.destination_tag)) ? Number(row.destination_tag) : null,
            feeDestination: PLATFORM_FEE_RECEIVER,
            subtotalAmount,
            feeAmount,
            subtotalUsd: quote.subtotal,
            feeUsd: quote.feeUsd,
            assetSymbol: asset.id === 'XRP' ? 'XRP' : 'RLUSD',
          });

          const batchPayload = await getXumm().payload.create({
            txjson: batchTx as any,
            options: { submit: true, expire: PAY_PAYLOAD_EXPIRE_MIN },
            ...(xrpQuote ? { custom_meta: { blob: { ...xrpQuote, ...batchBlobExtras } } } : {}),
          } as any);
          if (batchPayload?.uuid) {
            payload = batchPayload;
            atomicSplit = true;
          }
        }
      } catch (batchErr) {
        console.warn('XLS-56 Batch payload fallback to single Payment:', (batchErr as Error)?.message);
        payload = null;
        atomicSplit = false;
      }
    }

    if (!payload) {
      payload = await getXumm().payload.create({
        txjson: {
          TransactionType: 'Payment',
          Account: '',
          Destination: destination,
          // 0008: same tag exchange payers use, so either path matches the invoice.
          ...(isDestinationTag(Number(row.destination_tag)) ? { DestinationTag: Number(row.destination_tag) } : {}),
          Amount: xrplAmount as any,
          Memos: [
            {
              Memo: {
                MemoType: Buffer.from('ursadefi-invoice', 'utf8').toString('hex').toUpperCase(),
                MemoData: Buffer.from(JSON.stringify(memoPayload), 'utf8')
                  .toString('hex')
                  .toUpperCase(),
              },
            },
          ],
        },
        options: { submit: true, expire: PAY_PAYLOAD_EXPIRE_MIN },
        // Written by our server with the API secret; verify-payment checks the payment against it.
        ...(xrpQuote ? { custom_meta: { blob: { ...xrpQuote } } } : {}),
      } as any);
    }

    if (!payload?.uuid) {
      return NextResponse.json(
        { error: 'Xaman returned empty payload. Check API keys and destination.' },
        { status: 502 }
      );
    }
    await markKey(openKey);

    return NextResponse.json({
      uuid: payload.uuid,
      next: payload.next?.always,
      qr: payload.refs?.qr_png,
      destination,
      asset: asset.symbol,
      assetId: asset.id,
      amount,
      issued: isIssued(asset.id),
      issuer: asset.issuer || null,
      atomicSplit,
      ...(xrpQuote ? { drops: xrpQuote.drops, rate: xrpQuote.rate, rateSource: xrpQuote.source, quoteExpiresAt: new Date(xrpQuote.expiresAt).toISOString() } : {}),
      message: `Pay ${amount} ${asset.symbol} to settle invoice ${invoiceId}`.trim(),
    });
  } catch (error: any) {
    if (error instanceof AuthStoreUnavailable) {
      return NextResponse.json({ error: 'Temporarily unavailable' }, { status: 503 });
    }
    console.error('pay-invoice error:', error);
    return NextResponse.json({ error: 'Failed to create payment payload' }, { status: 500 });
  }
}
