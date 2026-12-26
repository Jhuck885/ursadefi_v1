import { randomUUID } from 'crypto';
import { DEMO_POLICY_ID, DEMO_SANDBOX_KEY } from '@/lib/polaris/demo-public';
import { polarisJson } from '@/lib/polaris/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const POLARIS_HOSTS = new Set(['polarisone.xyz', 'www.polarisone.xyz']);

function resolveOrigin(request: Request): string {
  const raw = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '';
  const host = (raw.split(',')[0] ?? '').split(':')[0]?.trim().toLowerCase() ?? '';
  return POLARIS_HOSTS.has(host) ? 'https://polarisone.xyz' : 'https://www.ursadefi.com';
}

function buildSandboxPayload(request: Request) {
  const origin = resolveOrigin(request);
  const sessionId = `sbx_${randomUUID()}`;
  return {
    mode: 'demo_sandbox',
    policy_id: DEMO_POLICY_ID,
    bearer_token: DEMO_SANDBOX_KEY,
    session_header: 'X-Polaris-Demo-Session',
    session_id: sessionId,
    endpoints: {
      scan: `${origin}/api/v1/polaris/scan`,
      verify_invoice: `${origin}/api/v1/polaris/verify`,
      verify_receipt: `${origin}/api/v1/polaris/receipts/verify`,
      mcp: `${origin}/api/v1/polaris/mcp`,
      agent_card: `${origin}/.well-known/polaris-agent-card.json`,
      llms_txt: `${origin}/llms.txt`,
    },
    mcp_config: {
      mcpServers: {
        'polaris-one': {
          url: `${origin}/api/v1/polaris/mcp`,
          headers: {
            Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
            'X-Polaris-Demo-Session': sessionId,
          },
        },
      },
    },
    curl_example: [
      `curl -s -X POST '${origin}/api/v1/polaris/scan' \\`,
      `  -H 'Authorization: Bearer ${DEMO_SANDBOX_KEY}' \\`,
      `  -H 'X-Polaris-Demo-Session: ${sessionId}' \\`,
      `  -H 'Content-Type: application/json' \\`,
      `  -d '{"policy_id":"${DEMO_POLICY_ID}","idempotency_key":"demo_1","domain":"erp_sap","agent_id":"sap-joule-01","action_type":"approve_invoice","counterparty":"Northstar Logistics LLC","destination":"ACH-021000021-4821","amount_minor":42800,"currency":"USD","claim_summary":"Approve SAP vendor invoice within auto-approve cap"}'`,
    ].join('\n'),
  };
}

export async function GET(request: Request) {
  return polarisJson(buildSandboxPayload(request));
}

export async function POST(request: Request) {
  return polarisJson(buildSandboxPayload(request));
}
