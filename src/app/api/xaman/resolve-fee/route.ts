import { NextRequest, NextResponse } from 'next/server';
import { getXumm } from '@/lib/xaman.server';
import { PLATFORM_FEE_RECEIVER, calcPlatformFee } from '@/lib/constants';
import { assertSameOrigin } from '@/lib/session';
import { errorStatus } from '@/lib/dal/core';
import { getOwnedInvoice, isFeePaid, markFeePaidVerified } from '@/lib/dal/invoices';
import { checkAmounts, isFeePayableStatus } from '@/lib/dal/pay-math';
import { txidFromPayload, verifyLedgerTx } from '@/lib/dal/verify-payload';
import { fetchLedgerTx } from '@/lib/xrpl-tx';
import { decodeFeeQuote, isStaleXrpQuote, signedAtMs } from '@/lib/fee-quote';

/**
 * Poll a pay-fee payload for the signed-in owner's invoice. Settles (status settled +
 * fee_paid_at + fee_tx_hash [+ fee_asset]) only after the VALIDATED XRPL tx delivers the 0.5% fee
 * to PLATFORM_FEE_RECEIVER with this invoice's platform-fee memo, in the asset the server quoted
 * for this payload: mainnet RLUSD for exactly the fee, or native XRP >= the quoted drops.
 * USDC and any other asset are refused.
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
    if (!isFeePayableStatus(owned.row.status)) {
      return NextResponse.json({ error: 'Platform fee is not payable for this invoice' }, { status: 409 });
    }
    const a = checkAmounts(owned.row);
    if (!a.ok) return NextResponse.json({ error: a.error }, { status: 400 });

    const payloadData = (await getXumm().payload.get(uuid)) as any;
    // The quote was written by pay-fee with our API secret; the client can't alter it.
    const q = decodeFeeQuote(payloadData?.custom_meta?.blob, String(owned.row.id));
    if (!q || q.feeCents !== a.feeCents) {
      return NextResponse.json({ error: 'This payment request does not match the invoice fee' }, { status: 422 });
    }
    const x = txidFromPayload(payloadData);
    if (!x.ok) {
      return NextResponse.json({ signed: false, settled: false, expired: x.reason === 'expired', reason: x.reason });
    }
    const ledger = await fetchLedgerTx(x.txid);
    const v = verifyLedgerTx(ledger, {
      txid: x.txid,
      invoiceId: String(owned.row.id),
      destination: PLATFORM_FEE_RECEIVER,
      usd: a.feeCents / 100,
      xrpUsd: null,
      memoType: 'platform-fee',
      asset: q.asset,
      minDrops: q.drops,
    });
    if (!v.ok) {
      return NextResponse.json(
        { signed: true, settled: false, expired: false, pending: !!v.pending, reason: v.reason },
        { status: v.pending ? 202 : 422 }
      );
    }
    // XRP quote age is measured at signing (Xaman resolved_at, else ledger close time), never at check time.
    if (isStaleXrpQuote(q, signedAtMs(payloadData, ledger))) {
      return NextResponse.json(
        { error: 'This XRP fee quote was signed more than 15 minutes after it was made, or its signing time is unknown. Start the fee payment again to get a fresh quote.', stale: true },
        { status: 409 }
      );
    }
    await markFeePaidVerified(owned.wallet, owned.row, v.txid, v.asset === 'XRP' ? 'XRP' : 'RLUSD');
    return NextResponse.json({ signed: true, settled: true, expired: false, txid: v.txid, asset: v.asset, destination: PLATFORM_FEE_RECEIVER });
  } catch (error) {
    if (errorStatus(error) !== 500) return NextResponse.json({ error: (error as Error).message }, { status: errorStatus(error) });
    console.error('resolve-fee error:', error);
    return NextResponse.json({ error: 'Failed to resolve fee payload' }, { status: 500 });
  }
}
