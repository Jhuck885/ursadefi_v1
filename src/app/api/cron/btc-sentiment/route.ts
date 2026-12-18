import { NextResponse } from 'next/server';
import { verifyCronBearer } from '@/lib/sentiment/auth';
import { runSentimentScoringCycle } from '@/lib/sentiment/runner';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = verifyCronBearer(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const tick = await runSentimentScoringCycle(new Date());
    return NextResponse.json({
      ok: true,
      tick_utc: tick.tick_utc,
      method_version: tick.method_version,
      composite: tick.composite,
      composite_status: tick.composite_status,
      live_pillars: tick.live_pillars,
      xcheck_status: tick.xcheck_status,
      divergence_pp: tick.divergence_pp,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Cron execution failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
