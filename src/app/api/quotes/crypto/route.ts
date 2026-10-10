import { NextResponse } from 'next/server';
import { getCoinQuotes } from '@/lib/coin-prices';

/** Display-only XRP/BTC quotes for the dashboard (server-side CoinGecko, cached). No auth, no PII. */
export async function GET() {
  const q = await getCoinQuotes();
  if (!q) {
    return NextResponse.json({ error: 'Price unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json(q, { headers: { 'Cache-Control': 'public, max-age=30, s-maxage=30' } });
}
