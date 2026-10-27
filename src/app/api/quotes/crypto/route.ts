import { NextResponse } from 'next/server';
import { getXrpPriceVerdict, XRP_PRICE_SOURCE } from '@/lib/xrp-price';

/**
 * Display-only XRP/USD for the dashboard card: the same XRP Ledger price the payment quotes use
 * (XRP/RLUSD AMM + order book, validated ledgers, safeguards). No auth, no PII.
 */
export async function GET() {
  const v = await getXrpPriceVerdict();
  if (!v.ok) {
    return NextResponse.json({ error: 'Price unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json(
    { xrp: { usd: v.price }, source: XRP_PRICE_SOURCE, label: 'XRPL on-ledger price', asOf: Date.now() },
    { headers: { 'Cache-Control': 'public, max-age=30, s-maxage=30, stale-while-revalidate=60' } },
  );
}
