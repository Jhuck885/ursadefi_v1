import { NextRequest, NextResponse } from 'next/server';
import { XummSdk } from 'xumm-sdk';
import { getPayableInvoice } from '@/lib/dal/invoices';
import { invoiceQuote } from '@/lib/dal/pay-math';
import { errorStatus } from '@/lib/dal/core';
import { getAsset, toXrplAmount, isIssued, type AssetId } from '@/lib/stablecoins';

const xumm = new XummSdk(
  process.env.XUMM_API_KEY!,
  process.env.XUMM_API_SECRET!
);

/**
 * Create a Xaman Payment payload for XRP or an issued stablecoin.
 * Body: { invoiceId, assetId }. Amount and destination are loaded from the DB.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const assetId = String(body.assetId || 'RLUSD').toUpperCase() as AssetId;
    const invoiceIdIn = body.invoiceId || body.id;
    if (!invoiceIdIn) {
      return NextResponse.json({ error: 'Missing invoice id' }, { status: 400 });
    }

    // Destination and amount come from the stored invoice, never the request body.
    let row;
    try {
      row = await getPayableInvoice(invoiceIdIn);
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || 'Invoice not found' }, { status: errorStatus(e) });
    }
    const quote = invoiceQuote(row);
    if (!quote.ok) {
      return NextResponse.json({ error: quote.error }, { status: 400 });
    }
    const destination = quote.destination;
    // XRP uses the stored xrp_amount (as the UI did); stablecoins use the stored USD total.
    const amount = assetId === 'XRP' && Number(row.xrp_amount) > 0 ? Number(row.xrp_amount) : quote.total;
    const invoiceId = String(row.id);

    const asset = getAsset(assetId);
    const xrplAmount = toXrplAmount(asset.id, amount);

    const memoPayload = { invoiceId, asset: asset.symbol, amount };

    const payload = await xumm.payload.create({
      txjson: {
        TransactionType: 'Payment',
        Account: '',
        Destination: destination,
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
      options: { submit: true },
    });

    if (!payload?.uuid) {
      return NextResponse.json(
        { error: 'Xaman returned empty payload. Check API keys and destination.' },
        { status: 502 }
      );
    }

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
      message: `Pay ${amount} ${asset.symbol} to settle invoice ${invoiceId || ''}`.trim(),
    });
  } catch (error: any) {
    console.error('pay-invoice error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to create payment payload' },
      { status: 500 }
    );
  }
}
