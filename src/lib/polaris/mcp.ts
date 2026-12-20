import { authenticatePolarisRequest, tenantFromAuthorization } from './auth';
import { consumeTenantVerifyLimit } from './durable-limits';
import { getPolarisRuntime, runtimeForTenant } from './runtime';
import { storeForAuth } from './request-store';
import { isDemoFixtureVerifyRequest, verifyInvoice } from './verify';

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

  return { status: 200, body: rpcError(id, -32602, 'Unknown tool') };
}