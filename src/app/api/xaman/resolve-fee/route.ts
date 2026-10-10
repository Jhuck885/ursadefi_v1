import { NextRequest, NextResponse } from 'next/server';
import { getXumm } from '@/lib/xaman.server';
import { PLATFORM_FEE_RECEIVER, calcPlatformFee } from '@/lib/constants';
import { assertSameOrigin } from '@/lib/session';
import { errorStatus } from '@/lib/dal/core';
import { getOwnedInvoice, isFeePaid, markFeePaidVerified } from '@/lib/dal/invoices';
import { checkAmounts, isFeePayableStatus } from '@/lib/dal/pay-math';
import { deliveredIsXrp, txidFromPayload, verifyLedgerTx } from '@/lib/dal/verify-payload';
import { fetchLedgerTx } from '@/lib/xrpl-tx';
import { getXrpUsd } from '@/lib/xrp-price';

/**
 * Poll a pay-fee payload for the signed-in owner's invoice. Settles (status settled +
 * fee_paid_at + fee_tx_hash) only after the VALIDATED XRPL tx delivers the 1% fee to
 * PLATFORM_FEE_RECEIVER with this invoice's platform-fee memo.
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

    const x = txidFromPayload((await getXumm().payload.get(uuid)) as any);
    if (!x.ok) {
      return NextResponse.json({ signed: false, settled: false, expired: x.reason === 'expired', reason: x.reason });
    }
    const ledger = await fetchLedgerTx(x.txid);
    const v = verifyLedgerTx(ledger, {
      txid: x.txid,
      invoiceId: String(owned.row.id),
      destination: PLATFORM_FEE_RECEIVER,
      usd: calcPlatformFee(a.subtotal),
      xrpUsd: deliveredIsXrp(ledger) ? await getXrpUsd() : null,
      memoType: 'platform-fee',
    });
    if (!v.ok) {
      return NextResponse.json(
        { signed: true, settled: false, expired: false, pending: !!v.pending, reason: v.reason },
        { status: v.pending ? 202 : 422 }
      );
    }
    await markFeePaidVerified(owned.wallet, owned.row, v.txid);
    return NextResponse.json({ signed: true, settled: true, expired: false, txid: v.txid, destination: PLATFORM_FEE_RECEIVER });
  } catch (error) {
    if (errorStatus(error) !== 500) return NextResponse.json({ error: (error as Error).message }, { status: errorStatus(error) });
    console.error('resolve-fee error:', error);
    return NextResponse.json({ error: 'Failed to resolve fee payload' }, { status: 500 });
  }
}
