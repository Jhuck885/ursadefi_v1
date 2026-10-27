import { NextRequest, NextResponse } from 'next/server';
import { getXumm } from '@/lib/xaman.server';
import { PLATFORM_FEE_RECEIVER } from '@/lib/constants';
import { assertSameOrigin } from '@/lib/session';
import { getOwnedInvoice, isFeePaid } from '@/lib/dal/invoices';
import { feeQuote } from '@/lib/dal/pay-math';
import { errorStatus } from '@/lib/dal/core';
import { getAsset, toXrplAmount } from '@/lib/stablecoins';
import { buildPayFeeTxJson } from '@/lib/pay-fee-txjson';
import { getXrpUsd } from '@/lib/xrp-price';
import { encodeFeeQuote, feeAssetFrom, feeDrops, FEE_PAYLOAD_EXPIRE_MIN } from '@/lib/fee-quote';


/**
 * Platform fee: paid in RLUSD (default, 1:1 with the stored USD fee) or XRP (at the server's
 * live price). The request may only pick the asset from that whitelist via `feeAsset`;
 * anything else means RLUSD. Amount, destination and memo come only from the server: the
 * stored invoice owned by the session wallet, the live price and server constants.
 * The quote is stored in the Xaman payload's custom_meta so resolve-fee can verify against it.
 */
export async function POST(request: NextRequest) {
  try {
    try {
      assertSameOrigin(request);
    } catch (e) {
      return NextResponse.json({ error: 'Forbidden' }, { status: errorStatus(e) });
    }
    const body = await request.json().catch(() => ({}));
    const invoice = body?.invoice ?? {};
    const invoiceId = invoice?.id ?? body?.invoiceId;

    if (!invoiceId) {
      return NextResponse.json({ error: 'Missing invoice data' }, { status: 400 });
    }

    if (!PLATFORM_FEE_RECEIVER || !PLATFORM_FEE_RECEIVER.startsWith('r')) {
      return NextResponse.json(
        { error: 'Platform fee receiver address is not configured' },
        { status: 500 }
      );
    }

    // Amounts and wallet come from the DB row owned by the session wallet, never the body.
    let owned;
    try {
      owned = await getOwnedInvoice(invoiceId);
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || 'Invoice not found' }, { status: errorStatus(e) });
    }
    // Fee can't be charged twice (status settled or fee_paid_at set).
    if (await isFeePaid(String(owned.row.id), owned.row.status)) {
      return NextResponse.json({ error: 'Platform fee already paid' }, { status: 409 });
    }
    const quote = feeQuote(owned.row);
    if (!quote.ok) {
      return NextResponse.json({ error: quote.error }, { status: quote.status ?? 400 });
    }
    const feeUsd = quote.feeUsd;

    const feeCents = Math.round(feeUsd * 100);

    // Only the asset choice comes from the request, and only from {RLUSD, XRP}.
    const feeAsset = feeAssetFrom(body?.feeAsset);
    const asset = getAsset(feeAsset);

    let xrplAmount: string | { currency: string; issuer: string; value: string };
    let feeDisplay: string;
    let drops: number | undefined;
    if (feeAsset === 'XRP') {
      const d = feeDrops(feeCents, await getXrpUsd());
      if (d === null) {
        return NextResponse.json(
          { error: 'XRP price is unavailable right now. Pay the fee in RLUSD, or try XRP again in a minute.' },
          { status: 409 }
        );
      }
      drops = d;
      xrplAmount = String(d);
      feeDisplay = `${(d / 1e6).toFixed(6)} XRP`;
    } else {
      xrplAmount = toXrplAmount('RLUSD', feeUsd) as { currency: string; issuer: string; value: string };
      feeDisplay = `${feeUsd.toFixed(2)} ${asset.symbol}`;
    }

    // On-chain fee record: dual memos via pure builder (platform-fee + urn:ursadefi:fee).
    // Proof only, no enforcement. See docs/fee-memo.md.
    const txjson = buildPayFeeTxJson({
      destination: PLATFORM_FEE_RECEIVER,
      amount: xrplAmount,
      invoiceId: String(owned.row.id),
      feeUsd,
      assetSymbol: asset.symbol,
      wallet: owned.wallet,
    });

    let payload;
    try {
      payload = await getXumm().payload.create({
        txjson: txjson as any,
        options: { submit: true, expire: FEE_PAYLOAD_EXPIRE_MIN },
        custom_meta: {
          blob: encodeFeeQuote({ kind: 'platform-fee', invoiceId: String(owned.row.id), asset: feeAsset, feeCents, quotedAt: Date.now(), ...(drops ? { drops } : {}) }),
        },
      });
    } catch (xummErr: any) {
      console.error('Xumm payload.create failed:', xummErr);
      const detail =
        xummErr?.message ||
        xummErr?.response?.data?.error ||
        xummErr?.response?.data?.message ||
        JSON.stringify(xummErr?.response?.data || xummErr);
      return NextResponse.json(
        {
          error: `Xaman rejected fee payload: ${detail}`,
          destination: PLATFORM_FEE_RECEIVER,
          feeUsd,
          asset: asset.symbol,
        },
        { status: 502 }
      );
    }

    if (!payload?.uuid) {
      return NextResponse.json(
        {
          error: 'Xaman returned empty payload. Fee destination may need an RLUSD trustline.',
          destination: PLATFORM_FEE_RECEIVER,
          feeUsd,
          asset: asset.symbol,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      uuid: payload.uuid,
      next: payload.next?.always,
      qr: payload.refs?.qr_png,
      feeUsd,
      asset: asset.symbol,
      ...(drops ? { feeXrp: drops / 1e6 } : {}),
      destination: PLATFORM_FEE_RECEIVER,
      message: `Pay platform fee of ${feeDisplay}`,
    });
  } catch (error: any) {
    console.error('Xaman pay-fee error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to create fee payment payload' },
      { status: 500 }
    );
  }
}
