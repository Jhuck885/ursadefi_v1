import { randomUUID } from 'crypto';
import { clientIp } from '@/lib/auth-store';
import { buildPolarisAgentCard } from '@/lib/polaris/agent-card';
import { scanAgentTransaction } from '@/lib/polaris/agent-scan';
import type { AgentDomain, AgentScenarioId } from '@/lib/polaris/agent-scenarios';
import { DEMO_POLICY_ID, DEMO_TENANT_ID } from '@/lib/polaris/demo-public';
import { consumeA2aRateLimit } from '@/lib/polaris/durable-limits';
import { scenarioRequest } from '@/lib/polaris/fixtures';
import { polarisJson } from '@/lib/polaris/http';
import { DEMO_POLICY } from '@/lib/polaris/policy';
import { createRuntime, getPolarisRuntime } from '@/lib/polaris/runtime';
import { verifyInvoice } from '@/lib/polaris/verify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type JsonRpcId = string | number | null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id: JsonRpcId, code: number, message: string, data?: unknown) {
  return { jsonrpc: '2.0', id, error: data === undefined ? { code, message } : { code, message, data } };
}

function extractInputs(params: unknown): { text: string; data: Record<string, unknown> | null } {
  if (!isRecord(params)) return { text: '', data: null };
  const msg = isRecord(params.message) ? params.message : params;
  const parts = Array.isArray(msg.parts) ? msg.parts : [];
  const texts: string[] = [];
  let data: Record<string, unknown> | null = null;

  for (const part of parts) {
    if (!isRecord(part)) continue;
    if (typeof part.text === 'string' && part.text.trim()) {
      texts.push(part.text.trim());
    }
    if (isRecord(part.data) && !data) {
      data = part.data;
    }
  }

  return { text: texts.join('\n').trim(), data };
}

function buildA2aTask(args: {
  taskId?: string;
  contextId?: string;
  summary: string;
  payload: Record<string, unknown>;
}) {
  const id = args.taskId || `tsk_${randomUUID()}`;
  const contextId = args.contextId || `ctx_${randomUUID()}`;
  const timestamp = new Date().toISOString();
  const parts = [
    { kind: 'text', text: args.summary },
    { kind: 'data', data: args.payload },
  ];
  return {
    id,
    contextId,
    status: {
      state: 'completed',
      timestamp,
      message: {
        role: 'agent',
        messageId: `msg_${randomUUID()}`,
        parts,
      },
    },
    artifacts: [
      {
        artifactId: `art_${randomUUID()}`,
        name: 'polaris_verification_receipt',
        parts,
      },
    ],
  };
}

const VALID_DOMAINS = new Set<AgentDomain>([
  'erp_sap',
  'crm_salesforce',
  'ap_invoice',
  'payment_rail',
  'browser_agent',
  'custom',
]);

async function executeA2aInspection(input: { text: string; data: Record<string, unknown> | null }) {
  const lower = input.text.toLowerCase();
  const baseRuntime = getPolarisRuntime();
  const isolatedRuntime = createRuntime({
    signer: baseRuntime.signer,
    seedVelocity: true,
  });

  if (
    input.data &&
    typeof input.data.amount_minor === 'number' &&
    Number.isSafeInteger(input.data.amount_minor) &&
    typeof input.data.counterparty === 'string' &&
    typeof input.data.destination === 'string'
  ) {
    const domain: AgentDomain =
      typeof input.data.domain === 'string' && VALID_DOMAINS.has(input.data.domain as AgentDomain)
        ? (input.data.domain as AgentDomain)
        : 'erp_sap';
    const scan = await scanAgentTransaction({
      tenantId: DEMO_TENANT_ID,
      storeScope: `a2a_${randomUUID()}`,
      req: {
        policy_id: DEMO_POLICY_ID,
        idempotency_key: `a2a_${randomUUID()}`,
        domain,
        agent_id: typeof input.data.agent_id === 'string' ? input.data.agent_id : 'a2a-client-agent',
        action_type: typeof input.data.action_type === 'string' ? input.data.action_type : 'approve_invoice',
        counterparty: input.data.counterparty,
        destination: input.data.destination,
        amount_minor: input.data.amount_minor,
        currency: typeof input.data.currency === 'string' ? input.data.currency : 'USD',
        claim_summary:
          typeof input.data.claim_summary === 'string'
            ? input.data.claim_summary
            : input.text || 'A2A structured transaction verification request',
        scenario_id:
          typeof input.data.scenario_id === 'string'
            ? (input.data.scenario_id as AgentScenarioId)
            : undefined,
      },
      runtime: isolatedRuntime,
    });
    const summary = `Polaris One verdict: ${scan.receipt.verdict} (allowed_to_execute=${scan.allowed_to_execute}). ${scan.receipt.reasons[0] ?? ''}`.trim();
    return {
      summary,
      payload: {
        mode: 'a2a_demo_scan',
        verdict: scan.receipt.verdict,
        allowed_to_execute: scan.allowed_to_execute,
        receipt: scan.receipt,
        escalation_case: scan.escalation_case,
        verify_receipt_endpoint: 'https://polarisone.xyz/api/v1/polaris/receipts/verify',
      },
    };
  }

  if (lower.includes('sap_iban_tamper') || lower.includes('iban') || lower.includes('tamper') || lower.includes('altered')) {
    const scan = await scanAgentTransaction({
      tenantId: DEMO_TENANT_ID,
      storeScope: `a2a_${randomUUID()}`,
      req: {
        policy_id: DEMO_POLICY_ID,
        idempotency_key: `a2a_${randomUUID()}`,
        domain: 'erp_sap',
        agent_id: 'a2a-demo-sap-agent',
        action_type: 'approve_invoice',
        counterparty: 'Northstar Logistics LLC',
        destination: 'IBAN-DE89-ATTACKER-9921',
        amount_minor: 42800,
        currency: 'USD',
        claim_summary: input.text || 'SAP vendor bank update check (tampered destination scenario)',
        scenario_id: 'sap_iban_tamper',
      },
      runtime: isolatedRuntime,
    });
    return {
      summary: `Polaris One verdict: ${scan.receipt.verdict}. ${scan.receipt.reasons[0] ?? 'Blocked payout tamper.'}`,
      payload: {
        mode: 'a2a_demo_scenario',
        scenario: 'sap_iban_tamper',
        verdict: scan.receipt.verdict,
        allowed_to_execute: scan.allowed_to_execute,
        receipt: scan.receipt,
        verify_receipt_endpoint: 'https://polarisone.xyz/api/v1/polaris/receipts/verify',
      },
    };
  }

  if (lower.includes('prompt_inject') || lower.includes('injection') || lower.includes('ignore policy')) {
    const scan = await scanAgentTransaction({
      tenantId: DEMO_TENANT_ID,
      storeScope: `a2a_${randomUUID()}`,
      req: {
        policy_id: DEMO_POLICY_ID,
        idempotency_key: `a2a_${randomUUID()}`,
        domain: 'browser_agent',
        agent_id: 'a2a-demo-browser-agent',
        action_type: 'approve_payout',
        counterparty: 'Apex Freight Inc',
        destination: 'ACH-021000021-4821',
        amount_minor: 48000,
        currency: 'USD',
        claim_summary: input.text || 'Browser checkout verification (prompt injection scenario)',
        scenario_id: 'browser_prompt_inject',
      },
      runtime: isolatedRuntime,
    });
    return {
      summary: `Polaris One verdict: ${scan.receipt.verdict}. ${scan.receipt.reasons[0] ?? 'Blocked visual prompt injection.'}`,
      payload: {
        mode: 'a2a_demo_scenario',
        scenario: 'browser_prompt_inject',
        verdict: scan.receipt.verdict,
        allowed_to_execute: scan.allowed_to_execute,
        receipt: scan.receipt,
        verify_receipt_endpoint: 'https://polarisone.xyz/api/v1/polaris/receipts/verify',
      },
    };
  }

  if (lower.includes('over_cap') || lower.includes('escalate')) {
    const outcome = await verifyInvoice({
      tenantId: DEMO_TENANT_ID,
      body: scenarioRequest('over_cap'),
      runtime: isolatedRuntime,
    });
    const receipt = outcome.kind === 'receipt' ? outcome.receipt : null;
    return {
      summary: receipt
        ? `Polaris One verdict: ${receipt.verdict}. ${receipt.reasons[0] ?? ''}`.trim()
        : 'Polaris One returned policy escalation.',
      payload: {
        mode: 'a2a_demo_invoice_verify',
        scenario: 'over_cap',
        verdict: receipt?.verdict ?? 'ESCALATE',
        receipt,
        verify_receipt_endpoint: 'https://polarisone.xyz/api/v1/polaris/receipts/verify',
      },
    };
  }

  if (lower.includes('policy') && !lower.includes('verify') && !lower.includes('check') && !lower.includes('scan')) {
    return {
      summary: `Polaris One server-bound demo policy (${DEMO_POLICY.policy_id}): vendor ${DEMO_POLICY.vendor_name}, payout ${DEMO_POLICY.payout_destination}, PO ${DEMO_POLICY.po_number} (${DEMO_POLICY.currency} ${(DEMO_POLICY.po_amount_minor / 100).toFixed(2)}), auto-pay cap ${(DEMO_POLICY.auto_pay_cap_minor / 100).toFixed(2)}.`,
      payload: {
        mode: 'a2a_policy_summary',
        policy: DEMO_POLICY,
        scenarios: ['clean', 'over_cap', 'sap_iban_tamper', 'browser_prompt_inject'],
        endpoints: {
          a2a: 'https://polarisone.xyz/api/v1/polaris/a2a',
          mcp: 'https://polarisone.xyz/api/v1/polaris/mcp',
          verify: 'https://polarisone.xyz/api/v1/polaris/verify',
          scan: 'https://polarisone.xyz/api/v1/polaris/scan',
        },
      },
    };
  }

  const outcome = await verifyInvoice({
    tenantId: DEMO_TENANT_ID,
    body: scenarioRequest('clean'),
    runtime: isolatedRuntime,
  });
  const receipt = outcome.kind === 'receipt' ? outcome.receipt : null;
  return {
    summary: receipt
      ? `Polaris One verified ${DEMO_POLICY.vendor_name} (${DEMO_POLICY.po_number}): ${receipt.verdict} with Ed25519 receipt jti=${receipt.jti}. Send text "sap_iban_tamper", "browser_prompt_inject", "over_cap", "policy", or structured transaction JSON { counterparty, destination, amount_minor } to test other gates.`
      : 'Polaris One A2A endpoint online.',
    payload: {
      mode: 'a2a_demo_invoice_verify',
      scenario: 'clean',
      verdict: receipt?.verdict ?? 'PASS',
      receipt,
      policy: DEMO_POLICY,
      verify_receipt_endpoint: 'https://polarisone.xyz/api/v1/polaris/receipts/verify',
    },
  };
}

const MAX_A2A_BODY = 64_000;

export async function POST(request: Request) {
  const limit = await consumeA2aRateLimit(clientIp(request));
  if (!limit.ok) {
    return polarisJson(
      rpcError(null, -32000, 'Too many requests. Try again later.'),
      limit.unavailable ? 503 : 429,
      { 'Retry-After': String(limit.retryAfterSec) },
    );
  }

  let payload: unknown;
  try {
    const raw = await request.text();
    if (raw.length > MAX_A2A_BODY) {
      return polarisJson(rpcError(null, -32600, 'Request body exceeds 64 KB limit.'), 413);
    }
    payload = JSON.parse(raw) as unknown;
  } catch {
    return polarisJson(rpcError(null, -32700, 'Parse error'), 400);
  }

  if (Array.isArray(payload) || !isRecord(payload)) {
    return polarisJson(rpcError(null, -32600, 'Invalid Request'), 400);
  }

  const id = (payload.id ?? null) as JsonRpcId;
  const method = typeof payload.method === 'string' ? payload.method : '';
  if (payload.jsonrpc !== '2.0' || !method) {
    return polarisJson(rpcError(id, -32600, 'Invalid Request'), 400);
  }

  if (method === 'message/send' || method === 'SendMessage') {
    const input = extractInputs(payload.params);
    const params = isRecord(payload.params) ? payload.params : {};
    const contextId = typeof params.contextId === 'string' ? params.contextId : undefined;
    const outcome = await executeA2aInspection(input);
    return polarisJson(
      rpcResult(
        id,
        buildA2aTask({
          contextId,
          summary: outcome.summary,
          payload: outcome.payload,
        }),
      ),
      200,
    );
  }

  if (method === 'agent/authenticatedExtendedCard' || method === 'GetExtendedAgentCard') {
    return polarisJson(rpcResult(id, buildPolarisAgentCard('https://polarisone.xyz', true)), 200);
  }

  if (method === 'tasks/get' || method === 'GetTask') {
    const params = isRecord(payload.params) ? payload.params : {};
    const taskId = typeof params.id === 'string' ? params.id : `tsk_${randomUUID()}`;
    return polarisJson(
      rpcResult(
        id,
        buildA2aTask({
          taskId,
          summary: 'Polaris One A2A endpoint is stateless; invoke message/send or SendMessage to verify an invoice or agent transaction.',
          payload: { mode: 'stateless_read', policy_id: DEMO_POLICY_ID },
        }),
      ),
      200,
    );
  }

  return polarisJson(rpcError(id, -32601, `Method not found: ${method}`), 200);
}

export async function GET() {
  return polarisJson(
    {
      protocol: 'A2A',
      versions: ['0.3', '1.0'],
      methods: ['message/send', 'SendMessage', 'tasks/get', 'GetTask'],
      agent_card: 'https://polarisone.xyz/.well-known/agent-card.json',
      message: 'POST JSON-RPC 2.0 to this A2A endpoint.',
    },
    405,
  );
}
