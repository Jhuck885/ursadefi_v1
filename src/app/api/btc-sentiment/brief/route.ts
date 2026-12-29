import { NextResponse } from 'next/server';
import { getOrGenerateSentimentBrief } from '@/lib/sentiment/gemini-brief';
import { querySentimentDashboard } from '@/lib/sentiment/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const dashboard = await querySentimentDashboard('intraday');
  const result = await getOrGenerateSentimentBrief({ latestTick: dashboard.latest });
  return NextResponse.json(result, {
    headers: {
      'Cache-Control': 's-maxage=300, stale-while-revalidate=600',
    },
  });
}
