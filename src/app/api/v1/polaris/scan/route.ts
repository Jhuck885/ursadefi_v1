import { clientIp } from '@/lib/auth-store';
import { authenticatePolarisRequest } from '@/lib/polaris/auth';
import { consumeDemoAiDailyCap, consumeDemoPdfAiLimit, consumeTenantVerifyLimit } from '@/lib/polaris/durable-limits';
import { scanAgentTransaction } from '@/lib/polaris/agent-scan';
import { polarisJson } from '@/lib/polaris/http';
import { getPolarisRuntime, runtimeForTenant } from '@/lib/polaris/runtime';
import { hasRealVisualArtifact, type AgentDomain, type AgentScanRequest } from '@/lib/polaris/vlm-client';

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

const MAX_TENANT_SCAN_BODY = 15_000_000;
const MAX_DEMO_SCAN_BODY = 5_000_000;
const FORBIDDEN_OVERRIDE_KEYS = new Set([
  'policy',
  'rules',
  'override',
  'policy_override',
  'approved_vendor',
  'auto_pay_cap_minor',
  'payout_cap',
  'tenant_id',
  'verdict',
  'vote',
  'expected_verdict',
]);

function hasForbiddenUrlField(record: Record<string, unknown>): boolean {
  for (const key of Object.keys(record)) {
    if (/(^|_)(url|uri|href|link)$/i.test(key)) return true;
  }
  if (Array.isArray(record.visual_artifacts)) {
    for (const item of record.visual_artifacts) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        for (const key of Object.keys(item as Record<string, unknown>)) {
          if (/(^|_)(url|uri|href|link)$/i.test(key)) return true;
        }
      }
    }
  }
  return false;
}

export async function POST(request: Request) {
  const auth = await authenticatePolarisRequest(request.headers.get('authorization'), request.headers);
  if (!auth) {
    return polarisJson({ error: 'unauthorized', message: 'A Polaris One API key is required.' }, 401);
  }

  const maxBody = auth.mode === 'demo' ? MAX_DEMO_SCAN_BODY : MAX_TENANT_SCAN_BODY;
  const rawText = await request.text();
  if (rawText.length > maxBody) {
    return polarisJson({ error: 'file_too_large', message: 'Scan request payload exceeds the allowed size limit.' }, 413);
  }

  let rawObj: unknown;
  try {
    rawObj = JSON.parse(rawText) as unknown;
  } catch {
    return polarisJson({ error: 'invalid_json', message: 'Request body must be valid JSON.' }, 400);
  }

  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return polarisJson({ error: 'invalid_request', message: 'Request body must be a JSON object.' }, 400);
  }

  const record = rawObj as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (FORBIDDEN_OVERRIDE_KEYS.has(key.toLowerCase())) {
      return polarisJson(
        { error: 'policy_override_rejected', message: `Inline override field '${key}' is not permitted.` },
        400,
      );
    }
  }

  if (hasForbiddenUrlField(record)) {
    return polarisJson(
      { error: 'invalid_request', message: 'Remote artifact URLs are not accepted. Supply inline base64 bytes only.' },
      400,
    );
  }

  const body = record as Partial<AgentScanRequest>;

  if (auth.mode === 'tenant' && body.scenario_id !== undefined) {
    return polarisJson(
      {
        error: 'policy_override_rejected',
        message: 'scenario_id is only allowed in the public demo sandbox and is rejected for production tenants.',
      },
      400,
    );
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
    body.amount_minor <= 0 ||
    !body.currency ||
    !body.claim_summary
  ) {
    return polarisJson(
      { error: 'invalid_request', message: 'Missing or invalid agentic transaction scan fields (amount_minor must be > 0).' },
      400,
    );
  }

  if (auth.mode === 'demo' && hasRealVisualArtifact(body.visual_artifacts)) {
    const limit = await consumeDemoPdfAiLimit(clientIp(request));
    if (!limit.ok) {
      if (limit.unavailable) {
        return polarisJson({ error: 'rate_limit_unavailable', message: 'Rate limit store is temporarily unavailable.' }, 503);
      }
      return polarisJson(
        {
          error: 'rate_limited',
          message: 'Too many live vision scans from this address. Try a sample scenario or wait a few minutes.',
        },
        429,
        { 'Retry-After': String(limit.retryAfterSec) },
      );
    }
    const daily = await consumeDemoAiDailyCap();
    if (!daily.ok) {
      if (daily.unavailable) {
        return polarisJson({ error: 'rate_limit_unavailable', message: 'Rate limit store is temporarily unavailable.' }, 503);
      }
      return polarisJson(
        {
          error: 'rate_limited',
          message: 'The public demo has reached its daily live vision scan cap. Try a sample scenario.',
        },
        429,
        { 'Retry-After': String(daily.retryAfterSec) },
      );
    }
  }

  if (auth.mode === 'tenant') {
    const limit = await consumeTenantVerifyLimit(auth.tenantId);
    if (!limit.ok) {
      if (limit.unavailable) {
        return polarisJson({ error: 'rate_limit_unavailable', message: 'Rate limit store is temporarily unavailable.' }, 503);
      }
      return polarisJson(
        { error: 'rate_limited', message: 'Too many scan requests for this tenant. Try again later.' },
        429,
        { 'Retry-After': String(limit.retryAfterSec) },
      );
    }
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
