import { NextResponse } from 'next/server';
import { listPendingFlywheelForSync, markFlywheelForwarded } from '@/lib/polaris/escalations';
import { fetchPolarisVlmHealth, forwardEscalationResolutionToVlm } from '@/lib/polaris/vlm-client';
import { verifyCronBearer } from '@/lib/sentiment/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Self-maintaining Vercel Cron endpoint:
 * 1. Checks Polaris-VLM (Gemma 4 Apache 2.0) health.
 * 2. Retries forwarding any un-synced human escalation decisions to the VLM flywheel.
 * 3. Triggers `/v1/maintenance/tick` on `POLARIS_VLM_GUARD_URL` when configured.
 */
export async function GET(request: Request) {
  const auth = verifyCronBearer(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const health = await fetchPolarisVlmHealth();
  const pending = await listPendingFlywheelForSync(50);
  let forwarded = 0;

  for (const row of pending) {
    const ok = await forwardEscalationResolutionToVlm({
      caseId: row.case_id,
      decision: row.human_decision,
      reviewerId: row.reviewer_id,
      reviewerNotes: row.reviewer_notes ?? '',
    });
    if (ok) {
      await markFlywheelForwarded(row.id);
      forwarded += 1;
    }
  }

  let maintenanceTickOk: boolean | null = null;
  const baseUrl = process.env.POLARIS_VLM_GUARD_URL?.trim().replace(/\/+$/, '');
  if (baseUrl) {
    try {
      const tickRes = await fetch(`${baseUrl}/v1/maintenance/tick`, {
        method: 'POST',
        headers: {
          ...(process.env.POLARIS_VLM_API_KEY
            ? { Authorization: `Bearer ${process.env.POLARIS_VLM_API_KEY}` }
            : {}),
        },
        signal: AbortSignal.timeout(10_000),
      });
      maintenanceTickOk = tickRes.ok;
    } catch {
      maintenanceTickOk = false;
    }
  }

  return NextResponse.json({
    ok: true,
    checked_at: new Date().toISOString(),
    vlm_health: health,
    flywheel_pending: pending.length,
    flywheel_forwarded: forwarded,
    maintenance_tick_ok: maintenanceTickOk,
  });
}
