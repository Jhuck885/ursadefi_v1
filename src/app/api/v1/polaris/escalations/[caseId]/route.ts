import { authenticatePolarisRequest } from '@/lib/polaris/auth';
import { escalationDecisionForAgent, getEscalationForScope } from '@/lib/polaris/escalations';
import { polarisJson } from '@/lib/polaris/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ caseId: string }> },
) {
  const auth = await authenticatePolarisRequest(request.headers.get('authorization'), request.headers);
  if (!auth) {
    return polarisJson({ error: 'unauthorized', message: 'A Polaris One API key is required.' }, 401);
  }

  const { caseId } = await context.params;
  const record = await getEscalationForScope(caseId, auth.storeScope);
  if (!record) {
    return polarisJson({ error: 'not_found', message: 'Escalation case not found for this tenant.' }, 404);
  }

  return polarisJson({
    case: record,
    execution_decision: escalationDecisionForAgent(record),
    allowed_to_execute: record.status === 'APPROVED',
  });
}
