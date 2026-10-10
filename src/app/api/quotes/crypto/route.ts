import { NextResponse } from 'next/server';
import { getCoinQuotes } from '@/lib/coin-prices';

/** Display-only XRP/BTC quotes for the dashboard (server-side CoinGecko, cached). No auth, no PII. */
export async function GET() {
  const q = await getCoinQuotes();
  if (!q) {
    return NextResponse.json({ error: 'Price unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  // Fresh: cache 30s and serve stale-while-revalidate for 60s more. Stale (last-good): cache briefly.
  const cc = q.stale
    ? 'public, max-age=5, s-maxage=5'
    : 'public, max-age=30, s-maxage=30, stale-while-revalidate=60';
  return NextResponse.json(q, { headers: { 'Cache-Control': cc } });
}
