import type { LineItem } from './money';

export type Verdict = 'PASS' | 'FAIL' | 'ESCALATE';
export type CheckStatus = 'PASS' | 'FAIL' | 'FLAG' | 'SKIPPED';
export type HighlightField = 'vendor_name' | 'payout_destination' | 'po_number' | 'total_minor' | 'currency';
export type ModelVoteName = 'CLEAN' | 'MATCH' | 'FAIL' | 'ESCALATE' | 'NOVOTE' | 'TIMEOUT' | 'TRUNCATED';

export type InvoiceBody = {
  vendor_name: string;
  vendor_id: string;
  invoice_number: string;
  invoice_date: string;
  po_number: string | null;
  currency: string;
  payout_destination: string;
  line_items: LineItem[];
  total_minor: number;
};

export type ProofCheck = {
  id: 'vendor_payout' | 'po_math' | 'duplicate' | 'spend_cap' | 'loop_guard' | 'document_integrity';
  name: string;
  layer: 'L1' | 'L2';
  status: CheckStatus;
  evidence: string[];
  highlight?: HighlightField;
};

export type ModelVote = {
  label: string;
  pin: string;
  vote: ModelVoteName;
};

export type Consensus = {
  affirmations: number;
  required: 3;
  passed: boolean;
  votes: ModelVote[];
};

export type Receipt = {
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
  layers: { l1_ms: number; l2_ms: number | null };
  consensus: Consensus | null;
  checks: ProofCheck[];
  reasons: string[];
  document_invoice: InvoiceBody | null;
  key_id?: string;
  ed25519_signature?: string;
};

export type VerifyDocument = {
  filename?: string;
  media_type: string;
  content_base64: string;
};
