import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { GET as getEscalationStatus } from '@/app/api/v1/polaris/escalations/[caseId]/route';
import { GET as getEscalations } from '@/app/api/v1/polaris/escalations/route';
import { POST as resolveEscalation } from '@/app/api/v1/polaris/escalations/[caseId]/resolve/route';
import { POST as postScan } from '@/app/api/v1/polaris/scan/route';
import { GET as getVlmHealth } from '@/app/api/v1/polaris/vlm-health/route';
import { resetAgentScanGuardsForTest } from './agent-scan';
import { POLARIS_SCHEMA_VERSION } from './changelog';
import { DEMO_POLICY_ID, DEMO_SANDBOX_KEY } from './demo-public';
import { resetMemoryEscalationsForTest } from './escalations';
import { resetPolarisDemo } from './runtime';

beforeEach(() => {
  resetMemoryEscalationsForTest();
  resetAgentScanGuardsForTest();
  resetPolarisDemo({ seedVelocity: true });
});

describe('Polaris VLM universal scan & human escalation API', () => {
  it('scans SAP clean transaction -> PASS with schema headers and Ed25519 signature', async () => {
    const res = await postScan(
      new Request('http://localhost/api/v1/polaris/scan', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'Content-Type': 'application/json',
          'X-Polaris-Demo-Session': 'sess_test_1',
        },
        body: JSON.stringify({
          policy_id: DEMO_POLICY_ID,
          idempotency_key: 'idem_sap_clean_1',
          domain: 'erp_sap',
          source_system: 'SAP S/4HANA',
          agent_id: 'sap-joule-01',
          action_type: 'approve_invoice',
          counterparty: 'Northstar Logistics LLC',
          destination: 'ACH-021000021-4821',
          amount_minor: 42_800,
          currency: 'USD',
          claim_summary: 'Approve SAP invoice within cap',
          scenario_id: 'sap_clean_po',
        }),
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('x-polaris-schema-version')).toBe(POLARIS_SCHEMA_VERSION);
    const body = (await res.json()) as { receipt: { verdict: string; ed25519_signature?: string }; allowed_to_execute: boolean };
    expect(body.receipt.verdict).toBe('PASS');
    expect(body.allowed_to_execute).toBe(true);
    expect(body.receipt.ed25519_signature).toBeTruthy();
  });

  it('routes over-cap Salesforce refund to Human Escalation Queue and logs resolution to flywheel', async () => {
    const scanRes = await postScan(
      new Request('http://localhost/api/v1/polaris/scan', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'Content-Type': 'application/json',
          'X-Polaris-Demo-Session': 'sess_test_2',
        },
        body: JSON.stringify({
          policy_id: DEMO_POLICY_ID,
          idempotency_key: 'idem_sf_esc_1',
          domain: 'crm_salesforce',
          source_system: 'Salesforce Agentforce',
          agent_id: 'sf-agentforce-02',
          action_type: 'issue_refund',
          counterparty: 'Acme Enterprise Corp',
          destination: 'STRIPE-CUST-88412',
          amount_minor: 145_000,
          currency: 'USD',
          claim_summary: 'Issue SLA credit refund above auto-approve limit',
          scenario_id: 'sf_refund_escalate',
        }),
      }),
    );
    expect(scanRes.status).toBe(200);
    const scanBody = (await scanRes.json()) as {
      receipt: { verdict: string };
      allowed_to_execute: boolean;
      escalation_case: { case_id: string; status: string } | null;
    };
    expect(scanBody.receipt.verdict).toBe('ESCALATE');
    expect(scanBody.allowed_to_execute).toBe(false);
    expect(scanBody.escalation_case?.status).toBe('PENDING');

    const listRes = await getEscalations(
      new Request('http://localhost/api/v1/polaris/escalations', {
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'X-Polaris-Demo-Session': 'sess_test_2',
        },
      }),
    );
    const listBody = (await listRes.json()) as { cases: Array<{ case_id: string }> };
    expect(listBody.cases).toHaveLength(1);

    const caseId = scanBody.escalation_case!.case_id;
    const waitRes = await getEscalationStatus(
      new Request(`http://localhost/api/v1/polaris/escalations/${caseId}`, {
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'X-Polaris-Demo-Session': 'sess_test_2',
        },
      }),
      { params: Promise.resolve({ caseId }) },
    );
    expect(waitRes.status).toBe(200);
    expect(waitRes.headers.get('x-polaris-schema-version')).toBe(POLARIS_SCHEMA_VERSION);
    expect((await waitRes.json()).execution_decision).toBe('WAIT');

    const resolveRes = await resolveEscalation(
      new Request(`http://localhost/api/v1/polaris/escalations/${caseId}/resolve`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'Content-Type': 'application/json',
          'X-Polaris-Demo-Session': 'sess_test_2',
        },
        body: JSON.stringify({
          decision: 'REJECTED',
          reviewer_id: 'human_ops_1',
          reviewer_notes: 'Unverified refund escalation.',
        }),
      }),
      { params: Promise.resolve({ caseId }) },
    );
    expect(resolveRes.status).toBe(200);
    const resolveBody = (await resolveRes.json()) as { case: { status: string }; flywheel_recorded: boolean };
    expect(resolveBody.case.status).toBe('REJECTED');
    expect(resolveBody.flywheel_recorded).toBe(true);

    const abortRes = await getEscalationStatus(
      new Request(`http://localhost/api/v1/polaris/escalations/${caseId}`, {
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'X-Polaris-Demo-Session': 'sess_test_2',
        },
      }),
      { params: Promise.resolve({ caseId }) },
    );
    expect(abortRes.status).toBe(200);
    expect((await abortRes.json()).execution_decision).toBe('ABORT');
  });

  it('reports Gemma 4 Apache 2.0 VLM health with Polaris schema headers', async () => {
    const res = await getVlmHealth();
    expect(res.status).toBe(200);
    expect(res.headers.get('x-polaris-schema-version')).toBe(POLARIS_SCHEMA_VERSION);
    const body = (await res.json()) as { model_id: string; license: string };
    expect(body.model_id).toContain('gemma-4');
    expect(body.license).toBe('Apache-2.0');
  });

  it('blocks duplicate salted invoice fingerprints and triggers sub-agent loop circuit breaker', async () => {
    const basePayload = {
      policy_id: DEMO_POLICY_ID,
      domain: 'erp_sap',
      source_system: 'SAP S/4HANA',
      agent_id: 'sap-joule-01',
      action_type: 'approve_invoice',
      counterparty: 'Northstar Logistics LLC',
      destination: 'ACH-021000021-4821',
      amount_minor: 42_800,
      currency: 'USD',
      claim_summary: 'Approve invoice INV-DUP-77',
      scenario_id: 'sap_clean_po',
    };

    const first = await postScan(
      new Request('http://localhost/api/v1/polaris/scan', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'Content-Type': 'application/json',
          'X-Polaris-Demo-Session': 'sess_dup_loop',
        },
        body: JSON.stringify({
          ...basePayload,
          idempotency_key: 'dup_k_1',
          tool_payload: { invoice_id: 'INV-DUP-77', run_id: 'run_dup_check' },
        }),
      }),
    );
    expect(first.status).toBe(200);
    expect((await first.json()).receipt.verdict).toBe('PASS');

    const replay = await postScan(
      new Request('http://localhost/api/v1/polaris/scan', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'Content-Type': 'application/json',
          'X-Polaris-Demo-Session': 'sess_dup_loop',
        },
        body: JSON.stringify({
          ...basePayload,
          idempotency_key: 'dup_k_2',
          tool_payload: { invoice_id: 'INV-DUP-77', run_id: 'run_dup_check' },
        }),
      }),
    );
    expect(replay.status).toBe(200);
    const replayBody = (await replay.json()) as { receipt: { verdict: string; reasons: string[] } };
    expect(replayBody.receipt.verdict).toBe('FAIL');
    expect(replayBody.receipt.reasons.join(' ')).toContain('Duplicate salted invoice fingerprint');

    let ninthVerdict = '';
    for (let i = 0; i < 9; i += 1) {
      const res = await postScan(
        new Request('http://localhost/api/v1/polaris/scan', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
            'Content-Type': 'application/json',
            'X-Polaris-Demo-Session': 'sess_loop_test',
          },
          body: JSON.stringify({
            ...basePayload,
            amount_minor: 10_000 + i,
            idempotency_key: `loop_k_${i}`,
            tool_payload: { invoice_id: `INV-LOOP-${i}`, run_id: 'run_burst_1' },
          }),
        }),
      );
      const data = (await res.json()) as { receipt: { verdict: string } };
      if (i === 8) ninthVerdict = data.receipt.verdict;
    }
    expect(ninthVerdict).toBe('ESCALATE');
  });
});
