import { NextRequest, NextResponse } from 'next/server';
import { XummSdk } from 'xumm-sdk';
import { PLATFORM_FEE_RECEIVER } from '@/lib/constants';
import { assertSameOrigin } from '@/lib/session';
import { errorStatus } from '@/lib/dal/core';
import { getOwnedInvoice, isFeePaid, markFeePaidVerified } from '@/lib/dal/invoices';
import { calcPlatformFee } from '@/lib/constants';
import { checkAmounts } from '@/lib/dal/pay-math';
import { verifyPaymentPayload } from '@/lib/dal/verify-payload';
import { getXrpUsd } from '@/lib/xrp-price';

const xumm = new XummSdk(process.env.XUMM_API_KEY!, process.env.XUMM_API_SECRET!);

/**
 * Poll a pay-fee Xaman payload for the signed-in owner's invoice. Server-verified: settles the
 * invoice (status settled + fee_paid_at) only when the payload is a successful Payment of the
 * 1% fee to PLATFORM_FEE_RECEIVER, tagged with this invoice id.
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
    if (!/^[0-9a-f-]{36}$/i.test(uuid)) return NextResponse.json({ error: 'Missing uuid' }, { status: 400 });

    let owned;
    try {
      owned = await getOwnedInvoice(body?.invoiceId);
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || 'Invoice not found' }, { status: errorStatus(e) });
    }
    if (await isFeePaid(owned.row.id, owned.row.status)) {
      return NextResponse.json({ signed: true, settled: true, expired: false, alreadyPaid: true });
    }
    const a = checkAmounts(owned.row);
    if (!a.ok) return NextResponse.json({ error: a.error }, { status: 400 });

    const payload = (await xumm.payload.get(uuid)) as any;
    if (payload?.meta?.expired && !payload?.meta?.signed) {
      return NextResponse.json({ signed: false, settled: false, expired: true });
    }
    if (!payload?.meta?.signed) {
      return NextResponse.json({ signed: false, settled: false, expired: false });
    }
    const v = verifyPaymentPayload(payload, {
      invoiceId: String(owned.row.id),
      destination: PLATFORM_FEE_RECEIVER,
      usd: calcPlatformFee(a.subtotal),
      xrpUsd: typeof payload?.payload?.request_json?.Amount === 'string' ? await getXrpUsd() : null,
      memoType: 'platform-fee',
    });
    if (!v.ok) {
      return NextResponse.json({ signed: true, settled: false, expired: false, reason: v.reason }, { status: v.pending ? 200 : 422 });
    }
    await markFeePaidVerified(owned.wallet, owned.row);
    return NextResponse.json({ signed: true, settled: true, expired: false, txid: v.txid, destination: PLATFORM_FEE_RECEIVER });
  } catch (error) {
    if (errorStatus(error) !== 500) return NextResponse.json({ error: (error as Error).message }, { status: errorStatus(error) });
    console.error('resolve-fee error:', error);
    return NextResponse.json({ error: 'Failed to resolve fee payload' }, { status: 500 });
  }
}
