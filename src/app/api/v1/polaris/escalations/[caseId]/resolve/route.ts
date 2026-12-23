import { authenticatePolarisRequest } from '@/lib/polaris/auth';
import { resolveEscalationCase } from '@/lib/polaris/escalations';
import { polarisJson } from '@/lib/polaris/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: Promise<{ caseId: string }> },
) {
  const auth = await authenticatePolarisRequest(request.headers.get('authorization'), request.headers);
  if (!auth) {
    return polarisJson({ error: 'unauthorized', message: 'A Polaris One API key is required.' }, 401);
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
