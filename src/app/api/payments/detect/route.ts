import { NextRequest, NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/session';
import { errorStatus } from '@/lib/dal/core';
import { fetchInboundPayments } from '@/lib/xrpl-tx';
import { matchInboundPayments, type DetectAsset } from '@/lib/payment-detect';

export const dynamic = 'force-dynamic';

/**
 * Informational: look for a recent inbound Payment to `receiver` of about `amount`.
 * Body: { receiver, amount | xrpAmount, assetId? ('XRP' | 'RLUSD') }.
 * Only VALIDATED, tesSUCCESS Payments count, measured by meta.delivered_amount (never tx.Amount,
 * so a partial payment can't look like a full one). RLUSD must be the mainnet issuer; USDC is refused.
 * Tolerance is fixed on the server (a client value is ignored). Writes nothing.
 */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
  } catch (e) {
    return NextResponse.json({ error: 'Forbidden' }, { status: errorStatus(e) });
  }
  const body = await request.json().catch(() => ({}));
  const receiver = String(body?.receiver || '').trim();
  const raw = String(body?.assetId || (body?.xrpAmount ? 'XRP' : 'RLUSD')).toUpperCase();
  if (raw !== 'XRP' && raw !== 'RLUSD') return NextResponse.json({ error: 'Unsupported asset' }, { status: 400 });
  const asset = raw as DetectAsset;
  const expected = Number(body?.amount) || Number(body?.expected) || (asset === 'XRP' ? Number(body?.xrpAmount) : 0);
  const tolerance = asset === 'RLUSD' ? 0.01 : 0.02;
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(receiver)) return NextResponse.json({ error: 'Invalid receiver' }, { status: 400 });
  if (!(expected > 0) || !Number.isFinite(expected)) return NextResponse.json({ error: 'Invalid amount' }, { status: 400 });

  const txs = await fetchInboundPayments(receiver, 50);
  if (!txs) return NextResponse.json({ error: 'Ledger unavailable, try again' }, { status: 503 });
  const matches = matchInboundPayments(txs, { receiver, asset, min: expected * (1 - tolerance), max: expected * (1 + tolerance) });
  const best = matches[0] || null;
  return NextResponse.json({ detected: Boolean(best), match: best, matches, receiver, expected, assetId: asset, tolerance });
}
