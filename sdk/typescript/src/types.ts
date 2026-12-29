export type AgentDomain =
  | 'erp_sap'
  | 'crm_salesforce'
  | 'ap_invoice'
  | 'payment_rail'
  | 'browser_agent'
  | 'custom';

export type EnforcementMode = 'enforce' | 'shadow';
export type Verdict = 'PASS' | 'FAIL' | 'ESCALATE';
export type EscalationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AgentVisualArtifact {
  artifact_id: string;
  media_type: 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf' | string;
  content_base64: string;
  source_label?: string;
}

export interface AgentScanInput {
  policy_id?: string;
  idempotency_key?: string;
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
}

export interface PolarisReceipt {
  verdict: Verdict;
  verdict_id: string;
  policy_id: string;
  policy_hash: string;
  invoice_hash: string;
  tenant_id: string;
  payout_destination: string;
  amount_minor: number;
  currency: string;
  jti: string;
  ttl_seconds: number;
  expires_at: string;
  signed_at: string;
  latency_ms: number;
  rules_version: string;
  model_pins_hash: string;
  checks: Array<{
    id: string;
    name: string;
    layer: 'L1' | 'L2';
    status: 'PASS' | 'FAIL' | 'FLAG' | 'SKIPPED';
    evidence: string[];
  }>;
  reasons: string[];
  key_id?: string;
  ed25519_signature?: string;
}

export interface VlmVerdict {
  available: boolean;
  source: string;
  model_id: string;
  license: string;
  vote: 'CLEAN' | 'FAIL' | 'ESCALATE';
  confidence: number;
  visual_claim_mismatch: boolean;
  tampering_or_injection_signals: string[];
  anomalies: string[];
  human_review_summary: string;
  latency_ms: number;
  evidence_sha256: string;
}

export interface EscalationCase {
  case_id: string;
  status: EscalationStatus;
  summary: string;
  domain: AgentDomain;
  agent_id: string;
  action_type: string;
  counterparty: string;
  destination: string;
  amount_minor: number;
  currency: string;
  reviewer_notes: string | null;
  resolved_at: string | null;
}

export interface AgentScanResponse {
  receipt: PolarisReceipt;
  vlm: VlmVerdict;
  mode: EnforcementMode;
  allowed_to_execute: boolean;
  escalation_case: EscalationCase | null;
}

export interface EscalationStatusResponse {
  case: EscalationCase;
  execution_decision: 'PROCEED' | 'ABORT' | 'WAIT';
  allowed_to_execute: boolean;
}

export interface VerifyInvoiceInput {
  policy_id?: string;
  claim?: Record<string, unknown>;
  document: {
    filename?: string;
    media_type: string;
    content_base64: string;
  };
}

export interface VerifyReceiptResponse {
  valid_signature: boolean;
  expired: boolean;
  usable: boolean;
  key_id: string;
  alg: string;
  verdict: Verdict;
  jti: string;
  detail: string;
}

export interface SandboxSessionResponse {
  mode: 'demo_sandbox';
  policy_id: string;
  bearer_token: string;
  session_header: string;
  session_id: string;
  endpoints: Record<string, string>;
}
