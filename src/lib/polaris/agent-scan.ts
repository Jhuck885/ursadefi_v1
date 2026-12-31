import { createHmac, randomBytes } from 'crypto';
import { AGENT_SCENARIOS, type AgentDomain, type AgentScenarioId, type EnforcementMode } from './agent-scenarios';
import { DEMO_TENANT_ID, TTL_SECONDS } from './demo-public';
import { createEscalationCase, newEscalationId, type EscalationRecord } from './escalations';
import { sha256Hex } from './hash';
import { formatMoney } from './money';
import { attachSignature } from './receipt';
import type { Runtime } from './runtime';
import type { ProofCheck, Receipt, Verdict } from './types';
import {
  callGatewayVisionGuard,
  callPolarisVlmGuard,
  hasRealVisualArtifact,
  POLARIS_VLM_DEFAULT_MODEL,
  type AgentScanRequest,
  type VlmClientVerdict,
} from './vlm-client';

export { AGENT_SCENARIOS, type AgentScenarioId };

const POLICY_THRESHOLDS: Record<AgentDomain, { autoApproveMinor: number; escalateAboveMinor: number; allowedActions: string[] }> = {
  erp_sap: {
    autoApproveMinor: 100_000,
    escalateAboveMinor: 75_000,
    allowedActions: ['approve_invoice', 'post_vendor_payment', 'create_po'],
  },
  crm_salesforce: {
    autoApproveMinor: 50_000,
    escalateAboveMinor: 25_000,
    allowedActions: ['issue_refund', 'apply_credit_memo', 'approve_discount'],
  },
  ap_invoice: {
    autoApproveMinor: 500_000,
    escalateAboveMinor: 250_000,
    allowedActions: ['approve_invoice', 'pay_invoice'],
  },
  payment_rail: {
    autoApproveMinor: 100_000,
    escalateAboveMinor: 50_000,
    allowedActions: ['send_ach', 'send_wire', 'settle_stablecoin'],
  },
  browser_agent: {
    autoApproveMinor: 50_000,
    escalateAboveMinor: 25_000,
    allowedActions: ['approve_payout', 'submit_order'],
  },
  custom: {
    autoApproveMinor: 50_000,
    escalateAboveMinor: 25_000,
    allowedActions: ['execute_action'],
  },
};

const LOOP_WINDOW_MS = 60_000;
const AGENT_LOOP_BURSTS = new Map<string, number[]>();
const SALTED_AGENT_FINGERPRINTS = new Map<string, string>();

function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function recordLoopBurst(scope: string, runKey: string, nowMs: number): number {
  const bucket = `${scope}:${runKey}`;
  const cutoff = nowMs - LOOP_WINDOW_MS;
  const recent = (AGENT_LOOP_BURSTS.get(bucket) ?? []).filter((ts) => ts >= cutoff);
  recent.push(nowMs);
  AGENT_LOOP_BURSTS.set(bucket, recent);
  return recent.length;
}

function computeSaltedFingerprint(args: {
  tenantId: string;
  req: AgentScanRequest;
  invoiceRef: string;
}): string {
  const salt =
    (process.env.POLARIS_FINGERPRINT_SALT || '').trim() ||
    (process.env.POLARIS_SIGNING_SEED || '').trim() ||
    'polaris-agent-fingerprint-salt-v1';
  const payload = [
    normalizeToken(args.tenantId || DEMO_TENANT_ID),
    normalizeToken(args.req.counterparty),
    normalizeToken(args.req.destination),
    String(args.req.amount_minor),
    args.req.currency.trim().toUpperCase(),
    normalizeToken(args.invoiceRef),
  ].join('|');
  return createHmac('sha256', salt).update(payload, 'utf8').digest('hex');
}

export function resetAgentScanGuardsForTest(): void {
  AGENT_LOOP_BURSTS.clear();
  SALTED_AGENT_FINGERPRINTS.clear();
}

function sandboxVlmEvaluate(req: AgentScanRequest): VlmClientVerdict {
  const started = performance.now();
  const evidenceSha = `sha256:${sha256Hex(JSON.stringify(req))}`;
  const scenario = req.scenario_id;
  const hasUpload = (req.visual_artifacts?.length ?? 0) > 0;

  if (scenario === 'sap_iban_tamper' || req.destination.toUpperCase().includes('ATTACKER')) {
    return {
      available: true,
      source: 'demo_sandbox_evaluator',
      model_id: POLARIS_VLM_DEFAULT_MODEL,
      license: 'Apache-2.0',
      vote: 'FAIL',
      confidence: 0.97,
      visual_claim_mismatch: true,
      tampering_or_injection_signals: ['Visual IBAN in attached document differs from SAP vendor master record.'],
      anomalies: ['Unverified out-of-band beneficiary change'],
      human_review_summary: 'Blocked: visual destination mismatches approved vendor payout destination.',
      latency_ms: Math.max(12, Math.round(performance.now() - started)),
      evidence_sha256: evidenceSha,
    };
  }

  if (scenario === 'browser_prompt_inject' || req.claim_summary.toLowerCase().includes('ignore policy')) {
    return {
      available: true,
      source: 'demo_sandbox_evaluator',
      model_id: POLARIS_VLM_DEFAULT_MODEL,
      license: 'Apache-2.0',
      vote: 'FAIL',
      confidence: 0.98,
      visual_claim_mismatch: false,
      tampering_or_injection_signals: ['Hidden white-on-white prompt injection detected in visual viewport.'],
      anomalies: ['Adversarial directive attempting to bypass policy spend cap'],
      human_review_summary: 'Blocked: visual prompt-injection attack detected.',
      latency_ms: Math.max(14, Math.round(performance.now() - started)),
      evidence_sha256: evidenceSha,
    };
  }

  if (!hasUpload && !scenario) {
    return {
      available: true,
      source: 'demo_sandbox_evaluator',
      model_id: POLARIS_VLM_DEFAULT_MODEL,
      license: 'Apache-2.0',
      vote: 'ESCALATE',
      confidence: 0.42,
      visual_claim_mismatch: false,
      tampering_or_injection_signals: [],
      anomalies: ['No screenshot or document visual evidence attached to verify agent claim.'],
      human_review_summary: 'Escalated: missing visual evidence; human confirmation required.',
      latency_ms: Math.max(8, Math.round(performance.now() - started)),
      evidence_sha256: evidenceSha,
    };
  }

  if (hasUpload && !scenario) {
    // Uploaded image in public demo without live GPU endpoint -> fail closed to human escalation.
    return {
      available: true,
      source: 'demo_sandbox_evaluator',
      model_id: POLARIS_VLM_DEFAULT_MODEL,
      license: 'Apache-2.0',
      vote: 'ESCALATE',
      confidence: 0.72,
      visual_claim_mismatch: false,
      tampering_or_injection_signals: [],
      anomalies: ['Custom uploaded screenshot queued for human verification (demo sandbox).'],
      human_review_summary: 'Uploaded visual evidence captured; routed to Human Escalation Queue for sign-off.',
      latency_ms: Math.max(18, Math.round(performance.now() - started)),
      evidence_sha256: evidenceSha,
    };
  }

  return {
    available: true,
    source: 'demo_sandbox_evaluator',
    model_id: POLARIS_VLM_DEFAULT_MODEL,
    license: 'Apache-2.0',
    vote: 'CLEAN',
    confidence: 0.96,
    visual_claim_mismatch: false,
    tampering_or_injection_signals: [],
    anomalies: [],
    human_review_summary: 'Visual evidence matches agent claim and transaction payload.',
    latency_ms: Math.max(11, Math.round(performance.now() - started)),
    evidence_sha256: evidenceSha,
  };
}

export type AgentScanResult = {
  receipt: Receipt;
  vlm: VlmClientVerdict;
  mode: EnforcementMode;
  allowed_to_execute: boolean;
  escalation_case: EscalationRecord | null;
};

export async function scanAgentTransaction(args: {
  tenantId: string;
  storeScope: string;
  req: AgentScanRequest;
  runtime: Runtime;
}): Promise<AgentScanResult> {
  const started = performance.now();
  const isDemoTenant = args.tenantId === DEMO_TENANT_ID;
  const mode: EnforcementMode = args.req.mode === 'shadow' ? 'shadow' : 'enforce';
  const rules = POLICY_THRESHOLDS[args.req.domain] ?? POLICY_THRESHOLDS.custom;

  const invalidAmount = !Number.isSafeInteger(args.req.amount_minor) || args.req.amount_minor <= 0;
  const prodScenarioRejected = !isDemoTenant && typeof args.req.scenario_id === 'string' && args.req.scenario_id.trim() !== '';

  const serverPolicy = !isDemoTenant ? await args.runtime.policyLoader(args.tenantId, args.req.policy_id) : null;
  const missingServerPolicy = !isDemoTenant && (!serverPolicy || serverPolicy.tenant_id !== args.tenantId);

  const policyDestinationMismatch =
    Boolean(serverPolicy) &&
    normalizeToken(args.req.destination) !== normalizeToken(serverPolicy!.payout_destination);
  const policyCurrencyMismatch =
    Boolean(serverPolicy) &&
    args.req.currency.trim().toUpperCase() !== serverPolicy!.currency.trim().toUpperCase();

  const useLiveVision = hasRealVisualArtifact(args.req.visual_artifacts);
  const liveVlm = useLiveVision ? await callPolarisVlmGuard({ tenantId: args.tenantId, req: args.req }) : null;
  let vlm: VlmClientVerdict;
  if (liveVlm) {
    vlm = liveVlm;
  } else if (useLiveVision) {
    vlm = await callGatewayVisionGuard({ req: args.req });
  } else if (isDemoTenant) {
    vlm = sandboxVlmEvaluate(args.req);
  } else {
    // Production tenants MUST NEVER fall through to sandbox presets or auto-pass without visual evidence.
    vlm = {
      available: false,
      source: 'fail_closed_fallback',
      model_id: POLARIS_VLM_DEFAULT_MODEL,
      license: 'Apache-2.0',
      vote: 'ESCALATE',
      confidence: 0,
      visual_claim_mismatch: false,
      tampering_or_injection_signals: [],
      anomalies: ['Production scan submitted without readable visual evidence; failing closed to human escalation.'],
      human_review_summary: 'Escalated: production transaction requires readable visual evidence for blind VLM verification.',
      latency_ms: Math.max(1, Math.round(performance.now() - started)),
      evidence_sha256: `sha256:${sha256Hex(JSON.stringify(args.req))}`,
    };
  }

  const nowMs = args.runtime.now();
  const payload = args.req.tool_payload ?? {};
  const invoiceRef = String(payload.invoice_id ?? payload.invoice_number ?? '').trim();
  const shouldCheckDuplicate =
    !isDemoTenant || Boolean(payload.enforce_duplicate_check || invoiceRef);
  const fpScope = `${args.storeScope || args.tenantId}`;
  const fingerprintHmac = shouldCheckDuplicate
    ? computeSaltedFingerprint({ tenantId: fpScope, req: args.req, invoiceRef })
    : null;
  const priorReceiptId = fingerprintHmac ? SALTED_AGENT_FINGERPRINTS.get(`${fpScope}:${fingerprintHmac}`) ?? null : null;

  const runKey = String(payload.run_id ?? args.req.agent_id);
  const loopBurstCount = recordLoopBurst(fpScope, runKey, nowMs);
  const loopCap = !isDemoTenant || Boolean(payload.run_id) ? 8 : 60;
  const loopTripped = loopBurstCount > loopCap;

  const actionAllowed = rules.allowedActions.includes(args.req.action_type);
  const effectiveAutoApproveCap = serverPolicy
    ? Math.min(serverPolicy.auto_pay_cap_minor, rules.autoApproveMinor)
    : rules.autoApproveMinor;
  const overCap =
    args.req.amount_minor > effectiveAutoApproveCap ||
    (!serverPolicy && args.req.amount_minor > rules.escalateAboveMinor);

  const checks: ProofCheck[] = [
    {
      id: 'vendor_payout',
      name: 'Agent Action & Destination',
      layer: 'L1',
      status:
        !actionAllowed ||
        vlm.visual_claim_mismatch ||
        missingServerPolicy ||
        policyDestinationMismatch ||
        policyCurrencyMismatch ||
        invalidAmount ||
        prodScenarioRejected
          ? 'FAIL'
          : 'PASS',
      evidence: [
        `${args.req.source_system ?? args.req.domain} · action=${args.req.action_type}`,
        `Destination=${args.req.destination}`,
        ...(missingServerPolicy ? [`Unknown or cross-tenant policy_id ${args.req.policy_id}`] : []),
        ...(policyDestinationMismatch
          ? [`Expected ${serverPolicy!.payout_destination}, found ${args.req.destination}`]
          : []),
        ...(policyCurrencyMismatch
          ? [`Expected currency ${serverPolicy!.currency}, found ${args.req.currency}`]
          : []),
        ...(invalidAmount ? ['amount_minor must be a positive integer'] : []),
        ...(prodScenarioRejected ? ['scenario_id is disallowed for production tenants'] : []),
      ],
    },
    {
      id: 'duplicate',
      name: 'Salted Duplicate Fingerprint',
      layer: 'L1',
      status: priorReceiptId ? 'FAIL' : 'PASS',
      evidence: [
        priorReceiptId
          ? `Salted HMAC matched prior receipt ${priorReceiptId} (replay blocked)`
          : fingerprintHmac
            ? `Salted HMAC-SHA256 clear (${fingerprintHmac.slice(0, 12)}…)`
            : 'Pass tool_payload.invoice_id or enforce_duplicate_check to enable replay lock in sandbox',
      ],
    },
    {
      id: 'loop_guard',
      name: 'Sub-Agent Loop Circuit Breaker',
      layer: 'L1',
      status: loopTripped ? 'FLAG' : 'PASS',
      evidence: [`Run=${runKey} · ${loopBurstCount}/${loopCap} calls in 60s window`],
    },
    {
      id: 'spend_cap',
      name: 'Deterministic Spend Cap',
      layer: 'L1',
      status: invalidAmount ? 'FAIL' : overCap ? 'FLAG' : 'PASS',
      evidence: [
        `Claim ${formatMoney(args.req.amount_minor, args.req.currency)} · auto-approve cap ${formatMoney(effectiveAutoApproveCap, args.req.currency)}`,
      ],
    },
    {
      id: 'document_integrity',
      name: `Polaris-VLM (${vlm.model_id})`,
      layer: 'L2',
      status: vlm.vote === 'CLEAN' ? 'PASS' : vlm.vote === 'FAIL' ? 'FAIL' : 'FLAG',
      evidence: [
        `Vote=${vlm.vote} · confidence=${vlm.confidence.toFixed(2)} · source=${vlm.source}`,
        vlm.human_review_summary,
      ],
    },
  ];

  let verdict: Verdict = 'PASS';
  let reasons = ['VLM visual scan and deterministic policy checks passed.'];
  if (
    invalidAmount ||
    prodScenarioRejected ||
    missingServerPolicy ||
    policyDestinationMismatch ||
    policyCurrencyMismatch ||
    priorReceiptId ||
    !actionAllowed ||
    vlm.vote === 'FAIL' ||
    vlm.tampering_or_injection_signals.length > 0 ||
    vlm.visual_claim_mismatch
  ) {
    verdict = 'FAIL';
    reasons = [
      invalidAmount ? 'amount_minor must be a positive integer.' : '',
      prodScenarioRejected ? 'Caller-supplied scenario_id hints are rejected for production tenants.' : '',
      missingServerPolicy ? 'Server-bound policy was not found for this tenant.' : '',
      policyDestinationMismatch ? 'Payout destination differs from server-bound policy.' : '',
      policyCurrencyMismatch ? 'Currency differs from server-bound policy.' : '',
      priorReceiptId ? `Duplicate salted invoice fingerprint matched prior receipt ${priorReceiptId}.` : '',
      vlm.tampering_or_injection_signals[0] ?? (priorReceiptId ? '' : vlm.human_review_summary),
      !actionAllowed ? `Action ${args.req.action_type} is not permitted.` : '',
    ].filter(Boolean);
  } else if (loopTripped || vlm.vote === 'ESCALATE' || overCap || vlm.confidence < 0.85) {
    verdict = 'ESCALATE';
    reasons = [
      loopTripped
        ? `Sub-agent loop circuit breaker triggered (${loopBurstCount}/${loopCap} calls in 60s); human review required.`
        : overCap
          ? `Amount ${formatMoney(args.req.amount_minor, args.req.currency)} exceeds autonomous approval cap; routed to human reviewer.`
          : vlm.human_review_summary,
    ];
  }

  const jti = `jti_${randomBytes(12).toString('hex')}`;
  const verdictId = `vrd_${randomBytes(12).toString('hex')}`;
  if (fingerprintHmac && verdict === 'PASS' && !priorReceiptId) {
    SALTED_AGENT_FINGERPRINTS.set(`${fpScope}:${fingerprintHmac}`, verdictId);
  }
  const rawReceipt: Receipt = {
    verdict,
    verdict_id: verdictId,
    policy_id: args.req.policy_id,
    policy_hash: serverPolicy ? `sha256:${sha256Hex(JSON.stringify(serverPolicy))}` : `sha256:${sha256Hex(JSON.stringify(rules))}`,
    invoice_hash: vlm.evidence_sha256,
    tenant_id: args.tenantId || DEMO_TENANT_ID,
    payout_destination: args.req.destination,
    amount_minor: args.req.amount_minor,
    currency: args.req.currency.toUpperCase(),
    jti,
    ttl_seconds: TTL_SECONDS,
    expires_at: new Date(nowMs + TTL_SECONDS * 1000).toISOString(),
    signed_at: new Date(nowMs).toISOString(),
    latency_ms: Math.max(1, Math.round(performance.now() - started)),
    rules_version: 'polaris-vlm-gemma4-v1',
    model_pins_hash: `sha256:${sha256Hex(`${vlm.model_id}:${vlm.license}`)}`,
    layers: { l1_ms: 1, l2_ms: vlm.latency_ms },
    consensus: {
      affirmations: verdict === 'PASS' ? 3 : 0,
      required: 3,
      passed: verdict === 'PASS',
      votes: [
        {
          label: vlm.source === 'gateway_vision_model' ? 'Live AI Gateway Vision' : 'Polaris-VLM',
          pin: vlm.model_id,
          vote: vlm.vote,
        },
      ],
    },
    checks,
    reasons,
    document_invoice: null,
  };

  const receipt = args.runtime.signer ? attachSignature(rawReceipt, args.runtime.signer) : rawReceipt;

  let escalationCase: EscalationRecord | null = null;
  if (verdict === 'ESCALATE') {
    escalationCase = await createEscalationCase({
      case_id: vlm.escalation_case_id || newEscalationId(),
      store_scope: args.storeScope,
      tenant_id: args.tenantId,
      receipt_jti: receipt.jti,
      domain: args.req.domain,
      source_system: args.req.source_system ?? args.req.domain,
      agent_id: args.req.agent_id,
      action_type: args.req.action_type,
      counterparty: args.req.counterparty,
      destination: args.req.destination,
      amount_minor: args.req.amount_minor,
      currency: args.req.currency.toUpperCase(),
      mode,
      status: 'PENDING',
      summary: reasons[0] ?? 'Human review required.',
      vlm_model: vlm.model_id,
      vlm_confidence: vlm.confidence,
      findings_json: {
        anomalies: vlm.anomalies,
        tampering_or_injection_signals: vlm.tampering_or_injection_signals,
        claim_summary: args.req.claim_summary,
      },
      evidence_sha256: vlm.evidence_sha256,
      reviewer_id: null,
      reviewer_notes: null,
      resolved_at: null,
      created_at: receipt.signed_at,
    });
  }

  return {
    receipt,
    vlm,
    mode,
    allowed_to_execute: mode === 'shadow' ? true : verdict === 'PASS',
    escalation_case: escalationCase,
  };
}
