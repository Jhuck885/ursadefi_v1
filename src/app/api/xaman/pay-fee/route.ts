import { NextRequest, NextResponse } from 'next/server';
import { getXumm } from '@/lib/xaman.server';
import { PLATFORM_FEE_RECEIVER } from '@/lib/constants';
import { assertSameOrigin } from '@/lib/session';
import { getOwnedInvoice, isFeePaid, markFeePaidVerified } from '@/lib/dal/invoices';
import { feeQuote } from '@/lib/dal/pay-math';
import { errorStatus } from '@/lib/dal/core';
import { getAsset, toXrplAmount } from '@/lib/stablecoins';
import { buildFeeMemo } from '@/lib/fee-memo';
import { getXrpUsd } from '@/lib/xrp-price';
import { encodeFeeQuote, feeAssetFrom, feeDrops, FEE_PAYLOAD_EXPIRE_MIN } from '@/lib/fee-quote';
import { fetchSentPayments } from '@/lib/xrpl-tx';
import { cancelFeePayload, feeIdentifier, FEE_PAYLOADS_PER_SLOT, findFeePayload, findLedgerFee, type OpenFeePayload } from '@/lib/fee-payload-guard';

const signLink = (uuid: string) => `https://xumm.app/sign/${uuid}`;

/** Response for an existing payload: the client opens it (if still live) and polls resolve-fee. */
function reuseResponse(o: OpenFeePayload, feeUsd: number) {
  return NextResponse.json({
    uuid: o.uuid,
    next: o.state === 'live' ? o.payload?.next?.always ?? signLink(o.uuid) : null,
    qr: o.payload?.refs?.qr_png,
    feeUsd,
    asset: o.asset,
    reused: true,
    signed: o.state === 'signed',
    destination: PLATFORM_FEE_RECEIVER,
    message: o.state === 'signed' ? 'A fee payment for this invoice was already signed. Checking it…' : 'A fee payment for this invoice is already open in Xaman.',
  });
}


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
    const invoiceIdStr = String(owned.row.id);

    // Only the asset choice comes from the request, and only from {RLUSD, XRP}.
    const feeAsset = feeAssetFrom(body?.feeAsset);

    // One fee per invoice: a fee already on the ledger is recorded (or blocks a second one), and an
    // open or signed Xaman request for this invoice is returned instead of creating another.
    const onLedger = await findLedgerFee(fetchSentPayments, {
      payer: owned.wallet,
      receiver: PLATFORM_FEE_RECEIVER,
      invoiceId: invoiceIdStr,
      feeCents,
      createdAt: (owned.row as { created_at?: unknown }).created_at,
    });
    if (onLedger.kind === 'unavailable') {
      return NextResponse.json({ error: 'Ledger unavailable, try again shortly' }, { status: 503 });
    }
    if (onLedger.kind === 'recordable') {
      try {
        await markFeePaidVerified(owned.wallet, owned.row, onLedger.txid, 'RLUSD');
      } catch (e) {
        if (errorStatus(e) !== 409) throw e;
      }
      return NextResponse.json({ error: 'Platform fee already paid', alreadyPaid: true, txid: onLedger.txid }, { status: 409 });
    }
    if (onLedger.kind === 'found') {
      return NextResponse.json(
        { error: 'A platform fee payment for this invoice is already on the ledger. Do not pay again; contact support to have it recorded.', txid: onLedger.txid },
        { status: 409 }
      );
    }
    const xumm = getXumm().payload;
    const api = { get: (id: string, returnErrors?: boolean) => xumm.get(id, returnErrors), cancel: (uuid: string) => xumm.cancel(uuid) };
    const lookup = () => findFeePayload(api, invoiceIdStr, Date.now());
    let found;
    try {
      found = await lookup();
    } catch (e) {
      // Can't tell whether a fee request is already open: don't create another.
      console.error('Xaman fee payload lookup failed:', e);
      return NextResponse.json({ error: 'Xaman unavailable, try again shortly' }, { status: 503 });
    }
    if (found.open && (found.open.state === 'signed' || found.open.asset === feeAsset)) return reuseResponse(found.open, feeUsd);
    if (found.open && !(await cancelFeePayload(api, found.open.uuid))) {
      // Different asset requested, but the open request can't be withdrawn (already opened in Xaman).
      return reuseResponse(found.open, feeUsd);
    }
    if (found.nextFree >= FEE_PAYLOADS_PER_SLOT) {
      return NextResponse.json({ error: 'Too many fee payment requests for this invoice. Try again in about 10 minutes.' }, { status: 429 });
    }
    const identifier = feeIdentifier(invoiceIdStr, found.slot, found.nextFree);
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
      payload = await xumm.create({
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
        options: { submit: true, expire: FEE_PAYLOAD_EXPIRE_MIN },
        custom_meta: {
          identifier,
          blob: encodeFeeQuote({ kind: 'platform-fee', invoiceId: String(owned.row.id), asset: feeAsset, feeCents, quotedAt: Date.now(), ...(drops ? { drops } : {}) }),
        },
      });
    } catch (xummErr: any) {
      // A concurrent request may have taken this identifier first: return its payload.
      const raced = await lookup().catch(() => null);
      if (raced?.open) return reuseResponse(raced.open, feeUsd);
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
      const raced = await lookup().catch(() => null);
      if (raced?.open) return reuseResponse(raced.open, feeUsd);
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
