import { timingSafeEqual } from 'node:crypto';
import { authenticatePolarisRequest } from '@/lib/polaris/auth';
import { resolveEscalationCase } from '@/lib/polaris/escalations';
import { polarisJson } from '@/lib/polaris/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function verifyReviewerToken(provided: string | null): boolean {
  const expected = process.env.POLARIS_REVIEWER_SECRET?.trim();
  if (!expected || !provided) return false;
  const a = Buffer.from(provided.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ caseId: string }> },
) {
  const auth = await authenticatePolarisRequest(request.headers.get('authorization'), request.headers);
  if (!auth) {
    return polarisJson({ error: 'unauthorized', message: 'A Polaris One API key is required.' }, 401);
  }

  // Separation of duties: on production tenants, an agent's Bearer API key alone
  // must never be able to self-approve its own human escalation case.
  if (auth.mode === 'tenant' && !verifyReviewerToken(request.headers.get('x-polaris-reviewer-token'))) {
    return polarisJson(
      {
        error: 'reviewer_auth_required',
        message: 'Production escalation resolution requires a separate X-Polaris-Reviewer-Token credential.',
      },
      403,
    );
  }

  const { caseId } = await context.params;
  let body: { decision?: string; reviewer_id?: string; reviewer_notes?: string };
  try {
    body = (await request.json()) as { decision?: string; reviewer_id?: string; reviewer_notes?: string };
  } catch {
    return polarisJson({ error: 'invalid_json', message: 'Body must be valid JSON.' }, 400);
  }

  if (body.decision !== 'APPROVED' && body.decision !== 'REJECTED') {
    return polarisJson({ error: 'invalid_request', message: 'decision must be APPROVED or REJECTED.' }, 400);
  }

  const outcome = await resolveEscalationCase({
    caseId,
    storeScope: auth.storeScope,
    decision: body.decision,
    reviewerId: (body.reviewer_id || 'human_reviewer').trim(),
    reviewerNotes: (body.reviewer_notes || '').trim(),
  });

  if (!outcome.ok) {
    return polarisJson(
      {
        error: outcome.code,
        message: outcome.code === 'not_found' ? 'Escalation case not found.' : 'Escalation case already resolved.',
      },
      outcome.code === 'not_found' ? 404 : 409,
    );
  }

  return polarisJson({
    case: outcome.record,
    flywheel_recorded: true,
    flywheel_forwarded_to_vlm: outcome.flywheelForwarded,
  });
}
