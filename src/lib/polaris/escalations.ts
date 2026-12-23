import { randomBytes } from 'crypto';
import { polarisAdminClient } from './supabase';
import { forwardEscalationResolutionToVlm, type AgentDomain, type EnforcementMode } from './vlm-client';

export type EscalationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type EscalationRecord = {
  case_id: string;
  store_scope: string;
  tenant_id: string;
  receipt_jti: string;
  domain: AgentDomain;
  source_system: string;
  agent_id: string;
  action_type: string;
  counterparty: string;
  destination: string;
  amount_minor: number;
  currency: string;
  mode: EnforcementMode;
  status: EscalationStatus;
  summary: string;
  vlm_model: string;
  vlm_confidence: number;
  findings_json: Record<string, unknown>;
  evidence_sha256: string;
  reviewer_id: string | null;
  reviewer_notes: string | null;
  resolved_at: string | null;
  created_at: string;
};

const memoryEscalations = new Map<string, EscalationRecord>();
const memoryFlywheel: Array<{
  case_id: string;
  store_scope: string;
  human_decision: 'APPROVED' | 'REJECTED';
  target_vlm_vote: 'CLEAN' | 'FAIL';
  reviewer_id: string;
  reviewer_notes: string;
  created_at: string;
}> = [];

export function newEscalationId(): string {
  return `esc_${randomBytes(10).toString('hex')}`;
}

export async function createEscalationCase(record: EscalationRecord): Promise<EscalationRecord> {
  const admin = polarisAdminClient();
  if (admin) {
    const { error } = await admin.from('polaris_escalations').insert(record);
    if (!error) return record;
  }
  memoryEscalations.set(record.case_id, record);
  return record;
}

export async function listEscalationsForScope(storeScope: string): Promise<EscalationRecord[]> {
  const admin = polarisAdminClient();
  if (admin) {
    const { data, error } = await admin
      .from('polaris_escalations')
      .select('*')
      .eq('store_scope', storeScope)
      .order('created_at', { ascending: false })
      .limit(30);
    if (!error && Array.isArray(data)) {
      return data as EscalationRecord[];
    }
  }
  return [...memoryEscalations.values()]
    .filter((item) => item.store_scope === storeScope)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function resolveEscalationCase(args: {
  caseId: string;
  storeScope: string;
  decision: 'APPROVED' | 'REJECTED';
  reviewerId: string;
  reviewerNotes: string;
}): Promise<{ ok: true; record: EscalationRecord; flywheelForwarded: boolean } | { ok: false; code: 'not_found' | 'already_resolved' }> {
  const resolvedAt = new Date().toISOString();
  const targetVote: 'CLEAN' | 'FAIL' = args.decision === 'APPROVED' ? 'CLEAN' : 'FAIL';
  const admin = polarisAdminClient();

  if (admin) {
    const { data: existing } = await admin
      .from('polaris_escalations')
      .select('*')
      .eq('case_id', args.caseId)
      .eq('store_scope', args.storeScope)
      .maybeSingle();

    if (existing) {
      const row = existing as EscalationRecord;
      if (row.status !== 'PENDING') return { ok: false, code: 'already_resolved' };
      const { error: updateErr } = await admin
        .from('polaris_escalations')
        .update({
          status: args.decision,
          reviewer_id: args.reviewerId,
          reviewer_notes: args.reviewerNotes,
          resolved_at: resolvedAt,
        })
        .eq('case_id', args.caseId)
        .eq('store_scope', args.storeScope)
        .eq('status', 'PENDING');
      if (!updateErr) {
        const forwarded = await forwardEscalationResolutionToVlm({
          caseId: args.caseId,
          decision: args.decision,
          reviewerId: args.reviewerId,
          reviewerNotes: args.reviewerNotes,
        });
        await admin.from('polaris_vlm_flywheel').insert({
          case_id: args.caseId,
          store_scope: args.storeScope,
          human_decision: args.decision,
          target_vlm_vote: targetVote,
          reviewer_id: args.reviewerId,
          reviewer_notes: args.reviewerNotes,
          forwarded_to_vlm: forwarded,
        });
        return {
          ok: true,
          record: {
            ...row,
            status: args.decision,
            reviewer_id: args.reviewerId,
            reviewer_notes: args.reviewerNotes,
            resolved_at: resolvedAt,
          },
          flywheelForwarded: forwarded,
        };
      }
    }
  }

  const mem = memoryEscalations.get(args.caseId);
  if (!mem || mem.store_scope !== args.storeScope) return { ok: false, code: 'not_found' };
  if (mem.status !== 'PENDING') return { ok: false, code: 'already_resolved' };

  const updated: EscalationRecord = {
    ...mem,
    status: args.decision,
    reviewer_id: args.reviewerId,
    reviewer_notes: args.reviewerNotes,
    resolved_at: resolvedAt,
  };
  memoryEscalations.set(args.caseId, updated);
  const forwarded = await forwardEscalationResolutionToVlm({
    caseId: args.caseId,
    decision: args.decision,
    reviewerId: args.reviewerId,
    reviewerNotes: args.reviewerNotes,
  });
  memoryFlywheel.push({
    case_id: args.caseId,
    store_scope: args.storeScope,
    human_decision: args.decision,
    target_vlm_vote: targetVote,
    reviewer_id: args.reviewerId,
    reviewer_notes: args.reviewerNotes,
    created_at: resolvedAt,
  });
  return { ok: true, record: updated, flywheelForwarded: forwarded };
}

export async function getEscalationForScope(
  caseId: string,
  storeScope: string,
): Promise<EscalationRecord | null> {
  const admin = polarisAdminClient();
  if (admin) {
    const { data, error } = await admin
      .from('polaris_escalations')
      .select('*')
      .eq('case_id', caseId)
      .eq('store_scope', storeScope)
      .maybeSingle();
    if (!error && data) {
      return data as EscalationRecord;
    }
  }
  const mem = memoryEscalations.get(caseId);
  if (!mem || mem.store_scope !== storeScope) return null;
  return mem;
}

export async function listPendingFlywheelForSync(limit = 50): Promise<
  Array<{
    id: string;
    case_id: string;
    human_decision: 'APPROVED' | 'REJECTED';
    reviewer_id: string;
    reviewer_notes: string | null;
  }>
> {
  const admin = polarisAdminClient();
  if (!admin) return [];
  const { data, error } = await admin
    .from('polaris_vlm_flywheel')
    .select('id, case_id, human_decision, reviewer_id, reviewer_notes')
    .eq('forwarded_to_vlm', false)
    .order('created_at', { ascending: true })
    .limit(limit);
  if (error || !Array.isArray(data)) return [];
  return data as Array<{
    id: string;
    case_id: string;
    human_decision: 'APPROVED' | 'REJECTED';
    reviewer_id: string;
    reviewer_notes: string | null;
  }>;
}

export async function markFlywheelForwarded(id: string): Promise<void> {
  const admin = polarisAdminClient();
  if (!admin) return;
  await admin.from('polaris_vlm_flywheel').update({ forwarded_to_vlm: true }).eq('id', id);
}

export function escalationDecisionForAgent(record: EscalationRecord): 'WAIT' | 'PROCEED' | 'ABORT' {
  if (record.status === 'APPROVED') return 'PROCEED';
  if (record.status === 'REJECTED') return 'ABORT';
  return 'WAIT';
}

export function resetMemoryEscalationsForTest(): void {
  memoryEscalations.clear();
  memoryFlywheel.length = 0;
}
