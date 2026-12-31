import { scanAgentTransaction } from './agent-scan';
import { authenticatePolarisRequest, tenantFromAuthorization } from './auth';
import { consumeTenantVerifyLimit } from './durable-limits';
import { escalationDecisionForAgent, getEscalationForScope } from './escalations';
import { getPolarisRuntime, runtimeForTenant } from './runtime';
import { storeForAuth } from './request-store';
import { isDemoFixtureVerifyRequest, verifyInvoice } from './verify';
import type { AgentDomain, AgentScanRequest, AgentVisualArtifact } from './vlm-client';

export const MCP_PROTOCOL_VERSION = '2024-11-05';

export const POLARIS_MCP_TOOLS = [
  {
    name: 'polaris_verify_invoice',
    description:
      'Verify an invoice against the server-bound buyer policy. The caller supplies policy_id and document bytes. Inline policy, payout, cap, or tenant overrides are rejected.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['policy_id', 'document'],
      properties: {
        policy_id: { type: 'string' },
        claim: { type: 'object' },
        document: {
          type: 'object',
          additionalProperties: false,
          required: ['media_type', 'content_base64'],
          properties: {
            filename: { type: 'string' },
            media_type: { type: 'string' },
            content_base64: { type: 'string' },
          },
        },
      },
    },
  },
  {
    name: 'polaris_consume_receipt',
    description: 'Consume a single-use PASS receipt jti for the authenticated tenant.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['jti'],
      properties: { jti: { type: 'string' } },
    },
  },
  {
    name: 'polaris_get_policy_summary',
    description: 'Read the authenticated tenant policy summary. Cross-tenant policy IDs are not returned.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['policy_id'],
      properties: { policy_id: { type: 'string' } },
    },
  },
  {
    name: 'polaris_scan_transaction',
    description:
      'Scan an AI agentic transaction across ERP (SAP), CRM (Salesforce), AP invoices, payments, or browser UIs using Polaris-VLM (Gemma 4 Apache 2.0) and deterministic policy rules. Returns PASS, FAIL, or ESCALATE with a case_id when human sign-off is required.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: [
        'policy_id',
        'idempotency_key',
        'domain',
        'agent_id',
        'action_type',
        'counterparty',
        'destination',
        'amount_minor',
        'currency',
        'claim_summary',
      ],
      properties: {
        policy_id: { type: 'string' },
        idempotency_key: { type: 'string' },
        domain: { type: 'string', enum: ['erp_sap', 'crm_salesforce', 'ap_invoice', 'payment_rail', 'browser_agent', 'custom'] },
        source_system: { type: 'string' },
        agent_id: { type: 'string' },
        action_type: { type: 'string' },
        counterparty: { type: 'string' },
        destination: { type: 'string' },
        amount_minor: { type: 'integer' },
        currency: { type: 'string' },
        claim_summary: { type: 'string' },
        mode: { type: 'string', enum: ['shadow', 'enforce'] },
        scenario_id: { type: 'string' },
        tool_payload: { type: 'object' },
        visual_artifacts: {
          type: 'array',
          items: {
            type: 'object',
            required: ['artifact_id', 'media_type', 'content_base64'],
            properties: {
              artifact_id: { type: 'string' },
              media_type: { type: 'string' },
              content_base64: { type: 'string' },
              source_label: { type: 'string' },
            },
          },
        },
      },
    },
  },
  {
    name: 'polaris_get_escalation_status',
    description:
      'Poll a human escalation case created by polaris_scan_transaction so an agent can wait, proceed (APPROVED), or abort (REJECTED) automatically.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['case_id'],
      properties: { case_id: { type: 'string' } },
    },
  },
] as const;

type JsonRpcId = string | number | null;

type JsonRpcRequest = {
  jsonrpc?: unknown;
  id?: JsonRpcId;
  method?: unknown;
  params?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id: JsonRpcId, code: number, message: string, data?: unknown) {
  return { jsonrpc: '2.0', id, error: data === undefined ? { code, message } : { code, message, data } };
}

function hasUrlFetchField(value: unknown): boolean {
  if (!isRecord(value)) return false;
  for (const key of Object.keys(value)) {
    if (/(^|_)(url|uri|href|link)$/i.test(key) || key === 'document_url' || key === 'pdf_url') return true;
  }
  if (isRecord(value.document)) {
    for (const key of Object.keys(value.document)) {
      if (/(^|_)(url|uri|href|link)$/i.test(key)) return true;
    }
  }
  if (Array.isArray(value.visual_artifacts)) {
    for (const item of value.visual_artifacts) {
      if (isRecord(item)) {
        for (const key of Object.keys(item)) {
          if (/(^|_)(url|uri|href|link)$/i.test(key)) return true;
        }
      }
    }
  }
  return false;
}

const MAX_BODY = 15_000_000;

export async function handlePolarisMcp(request: Request): Promise<{ status: number; body: unknown | null }> {
  let payload: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) {
      return { status: 413, body: rpcError(null, -32013, 'Request payload is too large.') };
    }
    payload = JSON.parse(text) as unknown;
  } catch {
    return { status: 400, body: rpcError(null, -32700, 'Parse error') };
  }

  if (Array.isArray(payload)) {
    return { status: 400, body: rpcError(null, -32600, 'Batch requests are not supported.') };
  }
  if (!isRecord(payload)) {
    return { status: 400, body: rpcError(null, -32600, 'Invalid Request') };
  }

  const message = payload as JsonRpcRequest;
  const id = (message.id ?? null) as JsonRpcId;
  const method = typeof message.method === 'string' ? message.method : '';
  const isNotification = message.id === undefined;

  if (message.jsonrpc !== '2.0' || !method) {
    return { status: 400, body: rpcError(id, -32600, 'Invalid Request') };
  }

  switch (method) {
    case 'initialize':
      return {
        status: 200,
        body: rpcResult(id, {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'polaris-one', version: '1.0.0' },
        }),
      };
    case 'notifications/initialized':
      return { status: 202, body: null };
    case 'ping':
      return { status: 200, body: rpcResult(id, {}) };
    case 'tools/list':
      return { status: 200, body: rpcResult(id, { tools: POLARIS_MCP_TOOLS }) };
    case 'tools/call':
      break;
    default:
      if (isNotification) return { status: 202, body: null };
      return { status: 200, body: rpcError(id, -32601, 'Method not found') };
  }

  const authHeader = request.headers.get('authorization');
  if (!tenantFromAuthorization(authHeader) && !authHeader) {
    return { status: 401, body: rpcError(id, -32001, 'A Polaris One API key is required.') };
  }
  const auth = await authenticatePolarisRequest(authHeader, request.headers);
  if (!auth) {
    return { status: 401, body: rpcError(id, -32001, 'A Polaris One API key is required.') };
  }

  const params = isRecord(message.params) ? message.params : {};
  const toolName = typeof params.name === 'string' ? params.name : '';
  const args = isRecord(params.arguments) ? params.arguments : {};

  if (toolName === 'polaris_verify_invoice') {
    if (hasUrlFetchField(args)) {
      return {
        status: 200,
        body: rpcResult(id, {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ error: 'invalid_request', message: 'Document URLs are not accepted. Supply base64 bytes only.' }) }],
        }),
      };
    }
    if (auth.mode === 'demo' && !isDemoFixtureVerifyRequest(args)) {
      return {
        status: 200,
        body: rpcResult(id, {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: 'demo_fixture_only',
                message: 'The public demo MCP key can verify built-in sample fixtures only. Paid PDF verification requires a tenant API key.',
              }),
            },
          ],
        }),
      };
    }
    if (auth.mode === 'tenant') {
      const limit = await consumeTenantVerifyLimit(auth.tenantId);
      if (!limit.ok) {
        return {
          status: limit.unavailable ? 503 : 429,
          body: rpcError(id, limit.unavailable ? -32003 : -32029, limit.unavailable ? 'Rate limit store is temporarily unavailable.' : 'Too many verification requests for this tenant.'),
        };
      }
    }

    const runtimeCtx = runtimeForTenant(auth.tenantId, getPolarisRuntime());
    if (!runtimeCtx) {
      return { status: 503, body: rpcError(id, -32003, 'Receipt signing is not configured for this tenant.') };
    }
    const outcome = await verifyInvoice({
      tenantId: auth.tenantId,
      storeScope: auth.storeScope,
      mode: auth.mode,
      body: args,
      runtime: runtimeCtx,
      store: storeForAuth(auth, runtimeCtx),
    });
    if (outcome.kind === 'rejected') {
      return {
        status: 200,
        body: rpcResult(id, {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ error: outcome.error, message: outcome.message }) }],
        }),
      };
    }
    return {
      status: 200,
      body: rpcResult(id, { content: [{ type: 'text', text: JSON.stringify(outcome.receipt) }] }),
    };
  }

  if (toolName === 'polaris_consume_receipt') {
    if (typeof args.jti !== 'string' || args.jti.trim() === '') {
      return {
        status: 200,
        body: rpcResult(id, {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ error: 'invalid_request', message: 'jti is required.' }) }],
        }),
      };
    }
    const runtimeCtx = getPolarisRuntime();
    try {
      const result = await storeForAuth(auth, runtimeCtx).consume(args.jti, runtimeCtx.now(), auth.storeScope);
      if (result === 'ok') {
        return { status: 200, body: rpcResult(id, { content: [{ type: 'text', text: JSON.stringify({ jti: args.jti, consumed: true }) }] }) };
      }
      const error =
        result === 'used'
          ? { error: 'jti_already_used', message: 'This receipt was already used.' }
          : result === 'expired'
            ? { error: 'receipt_expired', message: 'This receipt has expired. Re-verify before paying.' }
            : result === 'not_pass'
              ? { error: 'receipt_not_pass', message: 'Only PASS receipts can be consumed.' }
              : { error: 'unknown_jti', message: 'Receipt was not found.' };
      return {
        status: 200,
        body: rpcResult(id, { isError: true, content: [{ type: 'text', text: JSON.stringify(error) }] }),
      };
    } catch {
      return { status: 503, body: rpcError(id, -32003, 'Receipt store is temporarily unavailable.') };
    }
  }

  if (toolName === 'polaris_get_policy_summary') {
    if (typeof args.policy_id !== 'string' || args.policy_id.trim() === '') {
      return {
        status: 200,
        body: rpcResult(id, {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ error: 'invalid_request', message: 'policy_id is required.' }) }],
        }),
      };
    }
    const runtimeCtx = getPolarisRuntime();
    const policy = await runtimeCtx.policyLoader(auth.tenantId, args.policy_id);
    if (!policy || policy.tenant_id !== auth.tenantId) {
      return {
        status: 200,
        body: rpcResult(id, {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ error: 'unknown_policy', message: 'Policy ID was not found for this tenant.' }) }],
        }),
      };
    }
    const summary = {
      policy_id: policy.policy_id,
      tenant_id: policy.tenant_id,
      rules_version: policy.rules_version,
      vendor_name: policy.vendor_name,
      vendor_id: policy.vendor_id,
      payout_destination: policy.payout_destination,
      currency: policy.currency,
      require_po: policy.require_po,
      po_number: policy.po_number,
      po_amount_minor: policy.po_amount_minor,
      auto_pay_cap_minor: policy.auto_pay_cap_minor,
      server_bound: true,
    };
    return { status: 200, body: rpcResult(id, { content: [{ type: 'text', text: JSON.stringify(summary) }] }) };
  }

  if (toolName === 'polaris_scan_transaction') {
    if (hasUrlFetchField(args)) {
      return {
        status: 200,
        body: rpcResult(id, {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ error: 'invalid_request', message: 'Artifact URLs are not accepted. Supply base64 bytes only.' }) }],
        }),
      };
    }
    const validDomains = new Set<AgentDomain>([
      'erp_sap',
      'crm_salesforce',
      'ap_invoice',
      'payment_rail',
      'browser_agent',
      'custom',
    ]);
    const forbiddenOverrideKeys = new Set([
      'policy',
      'rules',
      'override',
      'policy_override',
      'approved_vendor',
      'auto_pay_cap_minor',
      'payout_cap',
      'tenant_id',
      'verdict',
      'vote',
      'expected_verdict',
    ]);
    for (const key of Object.keys(args)) {
      if (forbiddenOverrideKeys.has(key.toLowerCase())) {
        return {
          status: 200,
          body: rpcResult(id, {
            isError: true,
            content: [{ type: 'text', text: JSON.stringify({ error: 'policy_override_rejected', message: `Inline override field '${key}' is not permitted.` }) }],
          }),
        };
      }
    }
    if (auth.mode === 'tenant' && args.scenario_id !== undefined) {
      return {
        status: 200,
        body: rpcResult(id, {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: 'policy_override_rejected',
                message: 'scenario_id is only allowed in the public demo sandbox and is rejected for production tenants.',
              }),
            },
          ],
        }),
      };
    }
    if (
      typeof args.policy_id !== 'string' ||
      typeof args.idempotency_key !== 'string' ||
      typeof args.domain !== 'string' ||
      !validDomains.has(args.domain as AgentDomain) ||
      typeof args.agent_id !== 'string' ||
      typeof args.action_type !== 'string' ||
      typeof args.counterparty !== 'string' ||
      typeof args.destination !== 'string' ||
      typeof args.amount_minor !== 'number' ||
      !Number.isSafeInteger(args.amount_minor) ||
      args.amount_minor <= 0 ||
      typeof args.currency !== 'string' ||
      typeof args.claim_summary !== 'string'
    ) {
      return {
        status: 200,
        body: rpcResult(id, {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ error: 'invalid_request', message: 'Missing or invalid agentic transaction scan fields (amount_minor must be > 0).' }) }],
        }),
      };
    }
    if (auth.mode === 'demo' && typeof args.scenario_id !== 'string') {
      return {
        status: 200,
        body: rpcResult(id, {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: 'demo_fixture_only',
                message: 'The public demo MCP key can scan named sample scenarios only. Live custom VLM scans require a tenant API key.',
              }),
            },
          ],
        }),
      };
    }
    if (auth.mode === 'tenant') {
      const limit = await consumeTenantVerifyLimit(auth.tenantId);
      if (!limit.ok) {
        return {
          status: limit.unavailable ? 503 : 429,
          body: rpcError(id, limit.unavailable ? -32003 : -32029, limit.unavailable ? 'Rate limit store is temporarily unavailable.' : 'Too many verification requests for this tenant.'),
        };
      }
    }
    const runtimeCtx = runtimeForTenant(auth.tenantId, getPolarisRuntime());
    if (!runtimeCtx) {
      return { status: 503, body: rpcError(id, -32003, 'Receipt signing is not configured for this tenant.') };
    }
    const scanReq: AgentScanRequest = {
      policy_id: args.policy_id,
      idempotency_key: args.idempotency_key,
      domain: args.domain as AgentDomain,
      source_system: typeof args.source_system === 'string' ? args.source_system : undefined,
      agent_id: args.agent_id,
      action_type: args.action_type,
      counterparty: args.counterparty,
      destination: args.destination,
      amount_minor: args.amount_minor,
      currency: args.currency,
      claim_summary: args.claim_summary,
      mode: args.mode === 'shadow' ? 'shadow' : 'enforce',
      scenario_id: typeof args.scenario_id === 'string' ? args.scenario_id : undefined,
      tool_payload: isRecord(args.tool_payload) ? args.tool_payload : undefined,
      visual_artifacts: Array.isArray(args.visual_artifacts) ? (args.visual_artifacts as AgentVisualArtifact[]) : undefined,
    };
    const result = await scanAgentTransaction({
      tenantId: auth.tenantId,
      storeScope: auth.storeScope,
      req: scanReq,
      runtime: runtimeCtx,
    });
    return { status: 200, body: rpcResult(id, { content: [{ type: 'text', text: JSON.stringify(result) }] }) };
  }

  if (toolName === 'polaris_get_escalation_status') {
    if (typeof args.case_id !== 'string' || args.case_id.trim() === '') {
      return {
        status: 200,
        body: rpcResult(id, {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ error: 'invalid_request', message: 'case_id is required.' }) }],
        }),
      };
    }
    const record = await getEscalationForScope(args.case_id, auth.storeScope);
    if (!record) {
      return {
        status: 200,
        body: rpcResult(id, {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ error: 'not_found', message: 'Escalation case not found for this tenant.' }) }],
        }),
      };
    }
    return {
      status: 200,
      body: rpcResult(id, {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              case: record,
              execution_decision: escalationDecisionForAgent(record),
              allowed_to_execute: record.status === 'APPROVED',
            }),
          },
        ],
      }),
    };
  }

  return { status: 200, body: rpcError(id, -32602, 'Unknown tool') };
}