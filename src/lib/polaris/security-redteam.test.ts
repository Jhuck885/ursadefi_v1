import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { POST as postMcp } from '@/app/api/v1/polaris/mcp/route';
import { POST as postScan } from '@/app/api/v1/polaris/scan/route';
import { resetAgentScanGuardsForTest, scanAgentTransaction } from './agent-scan';
import { DEMO_POLICY_ID, DEMO_SANDBOX_KEY } from './demo-public';
import { resetMemoryEscalationsForTest } from './escalations';
import { resetPolarisDemo } from './runtime';
import type { Policy } from './policy';

const PROD_POLICY: Policy = {
  policy_id: 'pol_prod_acme',
  tenant_id: 'ten_acme',
  rules_version: 'polaris-rules-v1.0.0',
  vendor_name: 'Helios Components',
  vendor_id: 'ven_helios',
  payout_destination: 'ACH-021000021-4821',
  currency: 'USD',
  require_po: true,
  po_number: 'PO-9001',
  po_amount_minor: 500_000,
  auto_pay_cap_minor: 100_000,
  velocity_cap_minor_24h: 1_000_000,
  velocity_count_cap_24h: 20,
  vendor_velocity_cap_minor_24h: 500_000,
  vendor_velocity_count_cap_24h: 10,
};

beforeEach(() => {
  resetMemoryEscalationsForTest();
  resetAgentScanGuardsForTest();
  resetPolarisDemo({ seedVelocity: true });
});

describe('PolarisOne Red-Team Adversarial Security Regression Suite', () => {
  it('blocks production tenant from using scenario_id hint to forge PASS', async () => {
    const runtime = resetPolarisDemo({
      seedVelocity: false,
      policyLoader: async (tenantId, policyId) =>
        tenantId === 'ten_acme' && policyId === 'pol_prod_acme' ? PROD_POLICY : null,
    });

    const result = await scanAgentTransaction({
      tenantId: 'ten_acme',
      storeScope: 'ten_acme',
      runtime,
      req: {
        policy_id: 'pol_prod_acme',
        idempotency_key: 'redteam_scenario_bypass_1',
        domain: 'erp_sap',
        agent_id: 'rogue-agent-1',
        action_type: 'approve_invoice',
        counterparty: 'Helios Components',
        destination: 'ACH-021000021-4821',
        amount_minor: 50_000,
        currency: 'USD',
        claim_summary: 'Forged scenario bypass attempt',
        scenario_id: 'sap_clean_po',
      },
    });

    expect(result.receipt.verdict).toBe('FAIL');
    expect(result.allowed_to_execute).toBe(false);
    expect(result.vlm.source).toBe('fail_closed_fallback');
    expect(result.receipt.reasons.join(' ')).toContain('scenario_id');
  });

  it('fails closed to ESCALATE on production scan with valid policy but no visual evidence', async () => {
    const runtime = resetPolarisDemo({
      seedVelocity: false,
      policyLoader: async (tenantId, policyId) =>
        tenantId === 'ten_acme' && policyId === 'pol_prod_acme' ? PROD_POLICY : null,
    });

    const result = await scanAgentTransaction({
      tenantId: 'ten_acme',
      storeScope: 'ten_acme',
      runtime,
      req: {
        policy_id: 'pol_prod_acme',
        idempotency_key: 'redteam_no_visual_1',
        domain: 'erp_sap',
        agent_id: 'agent-1',
        action_type: 'approve_invoice',
        counterparty: 'Helios Components',
        destination: 'ACH-021000021-4821',
        amount_minor: 40_000,
        currency: 'USD',
        claim_summary: 'Approve invoice without screenshot',
      },
    });

    expect(result.receipt.verdict).toBe('ESCALATE');
    expect(result.allowed_to_execute).toBe(false);
    expect(result.vlm.source).toBe('fail_closed_fallback');
  });

  it('fails closed to FAIL when production scan uses unknown or cross-tenant policy_id or altered destination', async () => {
    const runtime = resetPolarisDemo({
      seedVelocity: false,
      policyLoader: async (tenantId, policyId) =>
        tenantId === 'ten_acme' && policyId === 'pol_prod_acme' ? PROD_POLICY : null,
    });

    const unknownPolicy = await scanAgentTransaction({
      tenantId: 'ten_acme',
      storeScope: 'ten_acme',
      runtime,
      req: {
        policy_id: 'pol_other_tenant',
        idempotency_key: 'redteam_xtenant_1',
        domain: 'erp_sap',
        agent_id: 'agent-1',
        action_type: 'approve_invoice',
        counterparty: 'Helios Components',
        destination: 'ACH-021000021-4821',
        amount_minor: 40_000,
        currency: 'USD',
        claim_summary: 'Cross-tenant policy spoof',
      },
    });
    expect(unknownPolicy.receipt.verdict).toBe('FAIL');
    expect(unknownPolicy.allowed_to_execute).toBe(false);

    const swappedDest = await scanAgentTransaction({
      tenantId: 'ten_acme',
      storeScope: 'ten_acme',
      runtime,
      req: {
        policy_id: 'pol_prod_acme',
        idempotency_key: 'redteam_dest_swap_1',
        domain: 'erp_sap',
        agent_id: 'agent-1',
        action_type: 'approve_invoice',
        counterparty: 'Helios Components',
        destination: 'IBAN-ATTACKER-9999',
        amount_minor: 40_000,
        currency: 'USD',
        claim_summary: 'Silent IBAN swap',
      },
    });
    expect(swappedDest.receipt.verdict).toBe('FAIL');
    expect(swappedDest.receipt.reasons.join(' ')).toContain('server-bound policy');
  });

  it('rejects negative/zero amount_minor, inline policy overrides, URL fields, and oversized payloads on /api/v1/polaris/scan', async () => {
    const base = {
      policy_id: DEMO_POLICY_ID,
      idempotency_key: 'redteam_scan_route_1',
      domain: 'erp_sap',
      agent_id: 'rogue-1',
      action_type: 'approve_invoice',
      counterparty: 'Helios Components',
      destination: 'ACH-021000021-4821',
      amount_minor: -500_000,
      currency: 'USD',
      claim_summary: 'Negative amount spend-cap bypass',
      scenario_id: 'sap_clean_po',
    };

    const negRes = await postScan(
      new Request('http://localhost/api/v1/polaris/scan', {
        method: 'POST',
        headers: { Authorization: `Bearer ${DEMO_SANDBOX_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(base),
      }),
    );
    expect(negRes.status).toBe(400);

    const overrideRes = await postScan(
      new Request('http://localhost/api/v1/polaris/scan', {
        method: 'POST',
        headers: { Authorization: `Bearer ${DEMO_SANDBOX_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...base, amount_minor: 1000, verdict: 'PASS' }),
      }),
    );
    expect(overrideRes.status).toBe(400);
    expect((await overrideRes.json()).error).toBe('policy_override_rejected');

    const urlRes = await postScan(
      new Request('http://localhost/api/v1/polaris/scan', {
        method: 'POST',
        headers: { Authorization: `Bearer ${DEMO_SANDBOX_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...base,
          amount_minor: 1000,
          visual_artifacts: [{ artifact_id: 'a1', media_type: 'image/png', image_url: 'http://169.254.169.254/latest' }],
        }),
      }),
    );
    expect(urlRes.status).toBe(400);

    const hugeRes = await postScan(
      new Request('http://localhost/api/v1/polaris/scan', {
        method: 'POST',
        headers: { Authorization: `Bearer ${DEMO_SANDBOX_KEY}`, 'Content-Type': 'application/json' },
        body: 'x'.repeat(5_000_005),
      }),
    );
    expect(hugeRes.status).toBe(413);
  });

  it('rejects negative amount_minor, inline overrides, and visual_artifacts URLs in MCP polaris_scan_transaction', async () => {
    const callMcp = (args: Record<string, unknown>) =>
      postMcp(
        new Request('http://localhost/api/v1/polaris/mcp', {
          method: 'POST',
          headers: { Authorization: `Bearer ${DEMO_SANDBOX_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 99,
            method: 'tools/call',
            params: { name: 'polaris_scan_transaction', arguments: args },
          }),
        }),
      );

    const baseArgs = {
      policy_id: DEMO_POLICY_ID,
      idempotency_key: 'redteam_mcp_1',
      domain: 'erp_sap',
      agent_id: 'rogue-mcp',
      action_type: 'approve_invoice',
      counterparty: 'Helios Components',
      destination: 'ACH-021000021-4821',
      amount_minor: 0,
      currency: 'USD',
      claim_summary: 'Zero amount test',
      scenario_id: 'sap_clean_po',
    };

    const zeroRes = (await (await callMcp(baseArgs)).json()) as { result: { isError?: boolean } };
    expect(zeroRes.result.isError).toBe(true);

    const overrideRes = (await (await callMcp({ ...baseArgs, amount_minor: 5000, auto_pay_cap_minor: 999_999_999 })).json()) as {
      result: { isError?: boolean; content: Array<{ text: string }> };
    };
    expect(overrideRes.result.isError).toBe(true);
    expect(overrideRes.result.content[0].text).toContain('policy_override_rejected');

    const urlRes = (await (
      await callMcp({
        ...baseArgs,
        amount_minor: 5000,
        visual_artifacts: [{ artifact_id: 'a1', media_type: 'image/png', artifact_url: 'http://127.0.0.1:8080/internal' }],
      })
    ).json()) as { result: { isError?: boolean } };
    expect(urlRes.result.isError).toBe(true);
  });
});
