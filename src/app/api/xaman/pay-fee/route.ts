import { NextRequest, NextResponse } from 'next/server';
import { XummSdk } from 'xumm-sdk';
import { PLATFORM_FEE_RECEIVER } from '@/lib/constants';
import { assertSameOrigin } from '@/lib/session';
import { getOwnedInvoice, isFeePaid } from '@/lib/dal/invoices';
import { feeQuote, xrpForUsd } from '@/lib/dal/pay-math';
import { getXrpUsd } from '@/lib/xrp-price';
import { errorStatus } from '@/lib/dal/core';
import { getAsset, toXrplAmount, type AssetId } from '@/lib/stablecoins';
import { buildFeeMemo } from '@/lib/fee-memo';

const xumm = new XummSdk(
  process.env.XUMM_API_KEY!,
  process.env.XUMM_API_SECRET!
);

/**
 * Platform fee is collected in the same unit the invoice settled in.
 * Default: RLUSD (1:1 with invoice USD). XRP only if the invoice currency is XRP.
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

    const assetId = String(invoice.currency || invoice.settlementAsset || 'RLUSD').toUpperCase() as AssetId;
    const asset = getAsset(assetId === 'XRP' ? 'XRP' : assetId === 'USDC' ? 'USDC' : 'RLUSD');

    let xrplAmount: string | { currency: string; issuer: string; value: string };
    let feeDisplay: string;

    if (asset.id === 'XRP') {
      // Live price only; no fixed fallback. Refuse when no trustworthy rate is available.
      const x = xrpForUsd(feeUsd, await getXrpUsd());
      if (!x.ok) {
        return NextResponse.json({ error: x.error }, { status: 409 });
      }
      const feeXrp = x.xrp;
      xrplAmount = toXrplAmount('XRP', feeXrp) as string;
      feeDisplay = `${feeXrp} XRP`;
    } else {
      xrplAmount = toXrplAmount(asset.id, feeUsd) as any;
      feeDisplay = `${feeUsd.toFixed(2)} ${asset.symbol}`;
    }

    // On-chain fee record (urn:ursadefi:fee) for the future credit tracker.
    // Proof only, no enforcement. See docs/fee-memo.md.
    // fee_amount/fee_currency mirror the Amount actually sent (RLUSD by default).
    const feeMemo = buildFeeMemo({
      invoiceId: String(owned.row.id),
      wallet: owned.wallet,
      amount: xrplAmount,
      currency: asset.symbol,
    });

    let payload;
    try {
      payload = await xumm.payload.create({
        txjson: {
          TransactionType: 'Payment',
          Account: '',
          Destination: PLATFORM_FEE_RECEIVER,
          Amount: xrplAmount as any,
          Memos: [
            {
              Memo: {
                MemoType: Buffer.from('platform-fee', 'utf8').toString('hex').toUpperCase(),
                MemoData: Buffer.from(
                  JSON.stringify({
                    invoiceId: owned.row.id,
                    feeUsd,
                    asset: asset.symbol,
                  }),
                  'utf8'
                )
                  .toString('hex')
                  .toUpperCase(),
              },
            },
            feeMemo,
          ],
        },
        options: { submit: true },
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
          error: 'Xaman returned empty payload. Fee destination may need an RLUSD/USDC trustline.',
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
