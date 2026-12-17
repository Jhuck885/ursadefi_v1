import { NextResponse } from 'next/server';
import { querySentimentDashboard } from '@/lib/sentiment/store';
import type { SentimentRange } from '@/lib/sentiment/types';

export const dynamic = 'force-dynamic';

const VALID_RANGES = new Set<SentimentRange>(['intraday', '7d', '30d', 'all']);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawRange = (searchParams.get('range') || '7d').trim() as SentimentRange;
  const range: SentimentRange = VALID_RANGES.has(rawRange) ? rawRange : '7d';

  const payload = await querySentimentDashboard(range);
  return NextResponse.json(payload, {
    headers: {
      'Cache-Control': 's-maxage=60, stale-while-revalidate=300',
    },
  });
}
