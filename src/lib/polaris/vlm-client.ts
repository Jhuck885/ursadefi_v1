import type { AgentDomain, EnforcementMode } from './agent-scenarios';
import { sha256Hex } from './hash';

export type { AgentDomain, EnforcementMode };

export type AgentVisualArtifact = {
  artifact_id: string;
  media_type: string;
  content_base64: string;
  source_label?: string;
};

export type AgentScanRequest = {
  policy_id: string;
  idempotency_key: string;
  domain: AgentDomain;
  source_system?: string;
  agent_id: string;
  action_type: string;
  counterparty: string;
  destination: string;
  amount_minor: number;
  currency: string;
  claim_summary: string;
  mode?: EnforcementMode;
  tool_payload?: Record<string, unknown>;
  visual_artifacts?: AgentVisualArtifact[];
  scenario_id?: string;
};

export type VlmClientVerdict = {
  available: boolean;
  source: 'polaris_vlm_service' | 'demo_sandbox_evaluator' | 'fail_closed_fallback';
  model_id: string;
  license: 'Apache-2.0';
  vote: 'CLEAN' | 'FAIL' | 'ESCALATE';
  confidence: number;
  visual_claim_mismatch: boolean;
  tampering_or_injection_signals: string[];
  anomalies: string[];
  human_review_summary: string;
  latency_ms: number;
  escalation_case_id?: string | null;
  evidence_sha256: string;
  raw_receipt?: Record<string, unknown>;
};

export const POLARIS_VLM_DEFAULT_MODEL = process.env.POLARIS_VLM_MODEL || 'google/gemma-4-E4B-it';

/**
 * Calls the external self-maintaining Polaris One VLM guard service (`polaris-one-vlm`)
 * when `POLARIS_VLM_GUARD_URL` is configured. Fails closed to ESCALATE on timeout or error.
 */
export async function callPolarisVlmGuard(args: {
  tenantId: string;
  req: AgentScanRequest;
}): Promise<VlmClientVerdict | null> {
  const baseUrl = process.env.POLARIS_VLM_GUARD_URL?.trim().replace(/\/+$/, '');
  if (!baseUrl) return null;

  const started = performance.now();
  const evidenceSha = `sha256:${sha256Hex(JSON.stringify(args.req))}`;
  try {
    const response = await fetch(`${baseUrl}/v1/transactions/scan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.POLARIS_VLM_API_KEY
          ? { Authorization: `Bearer ${process.env.POLARIS_VLM_API_KEY}` }
          : {}),
      },
      body: JSON.stringify({
        tenant_id: args.tenantId,
        ...args.req,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      return {
        available: false,
        source: 'fail_closed_fallback',
        model_id: POLARIS_VLM_DEFAULT_MODEL,
        license: 'Apache-2.0',
        vote: 'ESCALATE',
        confidence: 0,
        visual_claim_mismatch: false,
        tampering_or_injection_signals: [],
        anomalies: [`Polaris-VLM service returned HTTP ${response.status}. Failing closed.`],
        human_review_summary: 'Polaris-VLM service error; escalated to human reviewer.',
        latency_ms: Math.round(performance.now() - started),
        evidence_sha256: evidenceSha,
      };
    }

    const receipt = (await response.json()) as Record<string, unknown>;
    const rawVerdict = String(receipt.verdict ?? 'ESCALATE');
    const vote: VlmClientVerdict['vote'] =
      rawVerdict === 'PASS' ? 'CLEAN' : rawVerdict === 'FAIL' ? 'FAIL' : 'ESCALATE';
    const reasons = Array.isArray(receipt.reasons) ? receipt.reasons.map(String) : [];

    return {
      available: true,
      source: 'polaris_vlm_service',
      model_id: POLARIS_VLM_DEFAULT_MODEL,
      license: 'Apache-2.0',
      vote,
      confidence: typeof receipt.confidence === 'number' ? receipt.confidence : 0.9,
      visual_claim_mismatch: vote === 'FAIL' && reasons.some((r) => r.toLowerCase().includes('mismatch')),
      tampering_or_injection_signals: reasons.filter((r) => r.toLowerCase().includes('security alert')),
      anomalies: vote === 'ESCALATE' ? reasons : [],
      human_review_summary: reasons[0] ?? 'Scanned by Polaris-VLM (Gemma 4 Apache 2.0).',
      latency_ms: Math.round(performance.now() - started),
      escalation_case_id: typeof receipt.escalation_case_id === 'string' ? receipt.escalation_case_id : null,
      evidence_sha256: typeof receipt.evidence_sha256 === 'string' ? receipt.evidence_sha256 : evidenceSha,
      raw_receipt: receipt,
    };
  } catch {
    return {
      available: false,
      source: 'fail_closed_fallback',
      model_id: POLARIS_VLM_DEFAULT_MODEL,
      license: 'Apache-2.0',
      vote: 'ESCALATE',
      confidence: 0,
      visual_claim_mismatch: false,
      tampering_or_injection_signals: [],
      anomalies: ['Polaris-VLM service unreachable or timed out. Failing closed.'],
      human_review_summary: 'Polaris-VLM unavailable; transaction escalated for human sign-off.',
      latency_ms: Math.round(performance.now() - started),
      evidence_sha256: evidenceSha,
    };
  }
}

export async function forwardEscalationResolutionToVlm(args: {
  caseId: string;
  decision: 'APPROVED' | 'REJECTED';
  reviewerId: string;
  reviewerNotes: string;
}): Promise<boolean> {
  const baseUrl = process.env.POLARIS_VLM_GUARD_URL?.trim().replace(/\/+$/, '');
  if (!baseUrl) return false;
  try {
    const response = await fetch(`${baseUrl}/v1/escalations/${encodeURIComponent(args.caseId)}/resolve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.POLARIS_VLM_API_KEY
          ? { Authorization: `Bearer ${process.env.POLARIS_VLM_API_KEY}` }
          : {}),
      },
      body: JSON.stringify({
        decision: args.decision,
        reviewer_id: args.reviewerId,
        reviewer_notes: args.reviewerNotes,
      }),
      signal: AbortSignal.timeout(5_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function fetchPolarisVlmHealth(): Promise<{
  configured: boolean;
  healthy: boolean;
  model_id: string;
  license: 'Apache-2.0';
  mode: 'live_vlm_service' | 'sandbox_evaluator';
  detail: string;
}> {
  const baseUrl = process.env.POLARIS_VLM_GUARD_URL?.trim().replace(/\/+$/, '');
  if (!baseUrl) {
    return {
      configured: false,
      healthy: true,
      model_id: POLARIS_VLM_DEFAULT_MODEL,
      license: 'Apache-2.0',
      mode: 'sandbox_evaluator',
      detail: 'Running built-in sandbox evaluator; set POLARIS_VLM_GUARD_URL to route to live Gemma 4 GPU service.',
    };
  }
  try {
    const res = await fetch(`${baseUrl}/v1/health`, { signal: AbortSignal.timeout(3_000) });
    if (!res.ok) {
      return {
        configured: true,
        healthy: false,
        model_id: POLARIS_VLM_DEFAULT_MODEL,
        license: 'Apache-2.0',
        mode: 'live_vlm_service',
        detail: `Polaris-VLM returned HTTP ${res.status}; fail-closed ESCALATE active.`,
      };
    }
    return {
      configured: true,
      healthy: true,
      model_id: POLARIS_VLM_DEFAULT_MODEL,
      license: 'Apache-2.0',
      mode: 'live_vlm_service',
      detail: 'Connected to Polaris-VLM (Google Gemma 4 Apache 2.0) self-maintaining service.',
    };
  } catch {
    return {
      configured: true,
      healthy: false,
      model_id: POLARIS_VLM_DEFAULT_MODEL,
      license: 'Apache-2.0',
      mode: 'live_vlm_service',
      detail: 'Polaris-VLM unreachable; fail-closed ESCALATE active.',
    };
  }
}
