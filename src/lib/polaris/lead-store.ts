import 'server-only';
import { DEMO_TENANT_ID } from './demo-public';
import { isSafeReceiptJti, type LeadInput } from './lead-request';
import { polarisAdminClient } from './supabase';

export class LeadStoreUnavailable extends Error {
  readonly reason: 'unconfigured' | 'failed';

  constructor(reason: 'unconfigured' | 'failed') {
    super('lead store unavailable');
    this.name = 'LeadStoreUnavailable';
    this.reason = reason;
  }
}

export type LeadRow = {
  work_email: string;
  email_domain: string;
  receipt_jti: string | null;
  verdict: 'PASS' | 'FAIL' | 'ESCALATE' | null;
  source: LeadInput['source'];
  source_path: '/products/polaris-one';
  user_agent: string | null;
};

const DEMO_SESSION_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const VERDICTS = new Set(['PASS', 'FAIL', 'ESCALATE']);

export function demoSessionScopeFromHeader(header: string | null): string | null {
  const session = header?.trim() ?? '';
  if (!session || !DEMO_SESSION_RE.test(session)) return null;
  return `${DEMO_TENANT_ID}:${session}`;
}

export async function lookupSessionReceipt(
  receiptJti: string | null,
  sessionScope: string | null,
): Promise<{ receipt_jti: string | null; verdict: LeadRow['verdict'] }> {
  if (!receiptJti || !isSafeReceiptJti(receiptJti) || !sessionScope) {
    return { receipt_jti: null, verdict: null };
  }
  const client = polarisAdminClient();
  if (!client) return { receipt_jti: null, verdict: null };
  const { data, error } = await client
    .from('polaris_demo_receipts')
    .select('jti, verdict')
    .eq('jti', receiptJti)
    .eq('session_scope', sessionScope)
    .maybeSingle();
  if (error || !data) return { receipt_jti: null, verdict: null };
  const jti = typeof (data as { jti?: unknown }).jti === 'string' ? (data as { jti: string }).jti : null;
  const verdictRaw = (data as { verdict?: unknown }).verdict;
  const verdict = typeof verdictRaw === 'string' && VERDICTS.has(verdictRaw) ? (verdictRaw as LeadRow['verdict']) : null;
  if (!jti || !verdict) return { receipt_jti: null, verdict: null };
  return { receipt_jti: jti, verdict };
}

/** Insert one lead. Duplicate work_email is treated as success and does not update the stored row. */
export async function saveLead(row: LeadRow): Promise<void> {
  const client = polarisAdminClient();
  if (!client) throw new LeadStoreUnavailable('unconfigured');
  const { error } = await client.from('polaris_leads').upsert(row, { onConflict: 'work_email', ignoreDuplicates: true });
  if (error) throw new LeadStoreUnavailable('failed');
}
