import { authenticatePolarisRequest } from '@/lib/polaris/auth';
import { scanAgentTransaction } from '@/lib/polaris/agent-scan';
import { polarisJson } from '@/lib/polaris/http';
import { getPolarisRuntime, runtimeForTenant } from '@/lib/polaris/runtime';
import type { AgentDomain, AgentScanRequest } from '@/lib/polaris/vlm-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const VALID_DOMAINS = new Set<AgentDomain>([
  'erp_sap',
  'crm_salesforce',
  'ap_invoice',
  'payment_rail',
  'browser_agent',
  'custom',
]);

export async function POST(request: Request) {
  const auth = await authenticatePolarisRequest(request.headers.get('authorization'), request.headers);
  if (!auth) {
    return polarisJson({ error: 'unauthorized', message: 'A Polaris One API key is required.' }, 401);
  }

  let body: Partial<AgentScanRequest>;
  try {
    body = (await request.json()) as Partial<AgentScanRequest>;
  } catch {
    return polarisJson({ error: 'invalid_json', message: 'Request body must be valid JSON.' }, 400);
  }

  if (
    !body.policy_id ||
    !body.idempotency_key ||
    !body.domain ||
    !VALID_DOMAINS.has(body.domain) ||
    !body.agent_id ||
    !body.action_type ||
    !body.counterparty ||
    !body.destination ||
    typeof body.amount_minor !== 'number' ||
    !Number.isSafeInteger(body.amount_minor) ||
    !body.currency ||
    !body.claim_summary
  ) {
    return polarisJson(
      { error: 'invalid_request', message: 'Missing or invalid agentic transaction scan fields.' },
      400,
    );
  }

  const runtimeCtx = runtimeForTenant(auth.tenantId, getPolarisRuntime());
  if (!runtimeCtx) {
    return polarisJson({ error: 'signing_unconfigured', message: 'Receipt signing is not configured.' }, 503);
  }

  const result = await scanAgentTransaction({
    tenantId: auth.tenantId,
    storeScope: auth.storeScope,
    req: body as AgentScanRequest,
    runtime: runtimeCtx,
  });

  return polarisJson(result);
}
