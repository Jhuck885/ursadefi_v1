import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { POST as postMcp } from './route';
import { POST as consumeReceipt } from '@/app/api/v1/polaris/receipts/consume/route';
import { DEMO_POLICY_ID, DEMO_SANDBOX_KEY } from '@/lib/polaris/demo-public';
import { scenarioRequest } from '@/lib/polaris/fixtures';
import { resetPolarisDemo } from '@/lib/polaris/runtime';
import type { Receipt } from '@/lib/polaris/types';

function rpc(method: string, params?: unknown, headers?: Record<string, string>, id: number | null = 1) {
  return postMcp(
    new Request('http://localhost/api/v1/polaris/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(id === null ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id, method, params }),
    }),
  );
}

beforeEach(() => {
  resetPolarisDemo({ seedVelocity: true });
  process.env.POLARIS_API_KEYS = 'tenant_a:ten_alpha,tenant_b:ten_beta';
  process.env.POLARIS_SIGNING_SEED = 'unit-test-production-seed';
});

describe('Polaris One MCP', () => {
  it('allows initialize, ping, and tools/list without auth and fails closed on tools/call', async () => {
    const init = await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    expect(init.status).toBe(200);
    expect(init.headers.get('cache-control')).toBe('no-store');
    expect((await init.json()).result.serverInfo.name).toBe('polaris-one');

    const ping = await rpc('ping');
    expect(ping.status).toBe(200);

    const listed = await rpc('tools/list');
    const tools = (await listed.json()).result.tools.map((tool: { name: string }) => tool.name);
    expect(tools).toEqual([
      'polaris_verify_invoice',
      'polaris_consume_receipt',
      'polaris_get_policy_summary',
      'polaris_scan_transaction',
      'polaris_get_escalation_status',
    ]);

    const initialized = await rpc('notifications/initialized', undefined, undefined, null);
    expect(initialized.status).toBe(202);

    const unauth = await rpc('tools/call', { name: 'polaris_get_policy_summary', arguments: { policy_id: DEMO_POLICY_ID } });
    expect(unauth.status).toBe(401);

    const bad = await rpc(
      'tools/call',
      { name: 'polaris_get_policy_summary', arguments: { policy_id: DEMO_POLICY_ID } },
      { Authorization: 'Bearer wrong' },
    );
    expect(bad.status).toBe(401);
  });

  it('rejects inline policy overrides and URL document fetches', async () => {
    const override = await rpc(
      'tools/call',
      {
        name: 'polaris_verify_invoice',
        arguments: { ...scenarioRequest('clean'), payout_destination: 'ACH ****9999' },
      },
      { Authorization: `Bearer ${DEMO_SANDBOX_KEY}` },
    );
    const overrideBody = await override.json();
    expect(overrideBody.result.isError).toBe(true);
    expect(overrideBody.result.content[0].text).toContain('policy_override_rejected');

    const urlFetch = await rpc(
      'tools/call',
      {
        name: 'polaris_verify_invoice',
        arguments: { policy_id: DEMO_POLICY_ID, document_url: 'https://example.com/invoice.pdf' },
      },
      { Authorization: `Bearer ${DEMO_SANDBOX_KEY}` },
    );
    const urlBody = await urlFetch.json();
    expect(urlBody.result.isError).toBe(true);
    expect(urlBody.result.content[0].text).toMatch(/base64 bytes only/);
  });

  it('restricts the demo MCP key to fixtures and consumes PASS receipts once per tenant', async () => {
    const uploaded = await rpc(
      'tools/call',
      {
        name: 'polaris_verify_invoice',
        arguments: {
          policy_id: DEMO_POLICY_ID,
          document: { media_type: 'application/pdf', content_base64: scenarioRequest('clean').document.content_base64 + 'AA==' },
        },
      },
      { Authorization: `Bearer ${DEMO_SANDBOX_KEY}` },
    );
    expect((await uploaded.json()).result.content[0].text).toContain('demo_fixture_only');

    const verified = await rpc(
      'tools/call',
      { name: 'polaris_verify_invoice', arguments: scenarioRequest('clean') },
      { Authorization: `Bearer ${DEMO_SANDBOX_KEY}` },
    );
    const receipt = JSON.parse((await verified.json()).result.content[0].text) as Receipt;
    expect(receipt.verdict).toBe('PASS');

    const consume = await rpc(
      'tools/call',
      { name: 'polaris_consume_receipt', arguments: { jti: receipt.jti } },
      { Authorization: `Bearer ${DEMO_SANDBOX_KEY}` },
    );
    expect(JSON.parse((await consume.json()).result.content[0].text).consumed).toBe(true);

    const replay = await rpc(
      'tools/call',
      { name: 'polaris_consume_receipt', arguments: { jti: receipt.jti } },
      { Authorization: `Bearer ${DEMO_SANDBOX_KEY}` },
    );
    expect((await replay.json()).result.content[0].text).toContain('jti_already_used');

    const restReplay = await consumeReceipt(
      new Request('http://localhost/api/v1/polaris/receipts/consume', {
        method: 'POST',
        headers: { Authorization: `Bearer ${DEMO_SANDBOX_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ jti: receipt.jti }),
      }),
    );
    expect(restReplay.status).toBe(409);
  });

  it('isolates policy summaries by authenticated tenant', async () => {
    const demo = await rpc(
      'tools/call',
      { name: 'polaris_get_policy_summary', arguments: { policy_id: DEMO_POLICY_ID } },
      { Authorization: `Bearer ${DEMO_SANDBOX_KEY}` },
    );
    const demoSummary = JSON.parse((await demo.json()).result.content[0].text);
    expect(demoSummary.tenant_id).toBe('ten_demo');

    const other = await rpc(
      'tools/call',
      { name: 'polaris_get_policy_summary', arguments: { policy_id: DEMO_POLICY_ID } },
      { Authorization: 'Bearer tenant_a' },
    );
    const otherBody = await other.json();
    expect(otherBody.result.isError).toBe(true);
    expect(otherBody.result.content[0].text).toContain('unknown_policy');
    expect(otherBody.result.content[0].text).not.toContain('ACH ****4821');
  });

  it('rejects oversized MCP payloads before JSON parsing', async () => {
    const huge = `{"jsonrpc":"2.0","id":1,"method":"ping","pad":"${'x'.repeat(15_000_001)}"}`;
    const response = await postMcp(
      new Request('http://localhost/api/v1/polaris/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: huge,
      }),
    );
    expect(response.status).toBe(413);
  });

  it('supports hands-off agent scan and escalation resume polling via MCP', async () => {
    const scanRpc = await rpc(
      'tools/call',
      {
        name: 'polaris_scan_transaction',
        arguments: {
          policy_id: DEMO_POLICY_ID,
          idempotency_key: 'mcp_sf_esc_1',
          domain: 'crm_salesforce',
          agent_id: 'sf-agentforce-mcp',
          action_type: 'issue_refund',
          counterparty: 'Acme Enterprise Corp',
          destination: 'STRIPE-CUST-88412',
          amount_minor: 145_000,
          currency: 'USD',
          claim_summary: 'Issue SLA credit refund above auto-approve cap',
          scenario_id: 'sf_refund_escalate',
        },
      },
      { Authorization: `Bearer ${DEMO_SANDBOX_KEY}` },
    );
    const scanPayload = JSON.parse((await scanRpc.json()).result.content[0].text) as {
      receipt: { verdict: string };
      allowed_to_execute: boolean;
      escalation_case: { case_id: string };
    };
    expect(scanPayload.receipt.verdict).toBe('ESCALATE');
    expect(scanPayload.allowed_to_execute).toBe(false);

    const statusRpc = await rpc(
      'tools/call',
      {
        name: 'polaris_get_escalation_status',
        arguments: { case_id: scanPayload.escalation_case.case_id },
      },
      { Authorization: `Bearer ${DEMO_SANDBOX_KEY}` },
    );
    const statusPayload = JSON.parse((await statusRpc.json()).result.content[0].text) as {
      execution_decision: string;
      allowed_to_execute: boolean;
    };
    expect(statusPayload.execution_decision).toBe('WAIT');
    expect(statusPayload.allowed_to_execute).toBe(false);
  });
});
