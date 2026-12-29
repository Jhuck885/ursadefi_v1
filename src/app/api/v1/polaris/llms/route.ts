import { POLARIS_SCHEMA_VERSION, polarisSchemaHeaders } from '@/lib/polaris/changelog';
import { polarisOpenApiSha256 } from '@/lib/polaris/openapi-hash';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BASE = 'https://polarisone.xyz';

function buildSummary(): string {
  return [
    '# Polaris One',
    '',
    '> Multimodal verification & execution guardrail for enterprise AI agents (SAP S/4HANA, Salesforce Agentforce, AP invoices, and payment rails). Polaris One does not hold funds; every decision emits an Ed25519-signed receipt (PASS, FAIL, or ESCALATE).',
    '',
    `Schema version: ${POLARIS_SCHEMA_VERSION} | OpenAPI SHA-256: ${polarisOpenApiSha256()}`,
    '',
    '<!-- /llms.txt is an emerging convention (https://llmstxt.org/), not an adopted standard. -->',
    '',
    '## Core Surfaces',
    `- [Live Terminal & Workbench](${BASE}/)`,
    `- [Whitepaper & Architecture (Rev 2)](${BASE}/whitepaper)`,
    `- [Public Ed25519 Receipt Verifier](${BASE}/verify)`,
    `- [Guardrail Comparison Matrix](${BASE}/compare)`,
    '',
    '## Agent & API Discovery',
    `- [Agent Card (A2A)](${BASE}/.well-known/polaris-agent-card.json)`,
    `- [MCP Server (JSON-RPC)](${BASE}/api/v1/polaris/mcp)`,
    `- [Universal Agentic Scan (Gemma 4 VLM + L1)](${BASE}/api/v1/polaris/scan)`,
    `- [AP Invoice Gate (3-of-3 Consensus)](${BASE}/api/v1/polaris/verify)`,
    `- [Public Ed25519 Receipt Verification](${BASE}/api/v1/polaris/receipts/verify)`,
    `- [Ed25519 Public Keys](${BASE}/api/v1/polaris/keys/ed25519_polaris_demo_v1)`,
    `- [Zero-Signup Sandbox Credentials](${BASE}/api/v1/polaris/sandbox)`,
    `- [OpenAPI 3.1 Spec](${BASE}/polaris-openapi.json)`,
    `- [Python & TypeScript Guardrail SDKs (LangChain, OpenAI Agents, CrewAI)](https://github.com/Jhuck885/ursadefi_v1/tree/main/sdk)`,
    `- [Self-Maintaining Changelog (polaris-sync)](${BASE}/api/v1/polaris/changelog)`,
    `- [Drift Check (polaris-sync)](${BASE}/api/v1/polaris/sync/check)`,
    '',
  ].join('\n');
}

function buildFull(): string {
  return [
    buildSummary(),
    '## Architecture Layers',
    '- L1 Deterministic Policy Engine: allowlists (actions, counterparties, destinations, currencies), spend caps, rolling 24h velocity bounds, duplicate replay prevention, server-bound policy hashes.',
    '- L2 Multimodal Verification: Self-hosted Apache 2.0 Google Gemma 4 E4B QLoRA VLM on NVIDIA L4/A10G/L40S GPUs (`polaris-vlm-gemma4-e4b-lora`) for UI screenshot/ERP/CRM scanning, plus 3-of-3 heterogeneous cross-family consensus (`anthropic/claude-haiku-5.5`, `openai/gpt-5-mini`, `google/gemini-3-flash`) for uploaded AP PDFs.',
    '- Fail-Closed Human Escalation Flywheel: `ESCALATE` verdicts pause execution, enqueue an audit case, let waiting agents poll `GET /api/v1/polaris/escalations/{caseId}` to resume on `APPROVED` or abort on `REJECTED`, and log human labels for retraining.',
    '- Split-Plane Zero-Knowledge Storage: Plane 1 stores redacted metadata/hash-chained receipts; Plane 2 stores envelope-encrypted payloads under split KEK custody.',
    '- polaris-sync: Machine-readable OpenAPI hash pinning (`X-Polaris-Schema-Version`, `X-Polaris-OpenAPI-Hash`), classified drift checks, and signed webhook notifications.',
    '',
    '## MCP Client Configuration',
    '```json',
    '{',
    '  "mcpServers": {',
    '    "polaris-one": {',
    `      "url": "${BASE}/api/v1/polaris/mcp",`,
    '      "headers": {',
    '        "Authorization": "Bearer polaris_demo_sandbox"',
    '      }',
    '    }',
    '  }',
    '}',
    '```',
    '',
    '## Free Zero-Signup Sandbox Quickstart',
    `Call \`POST ${BASE}/api/v1/polaris/sandbox\` to receive a scoped \`X-Polaris-Demo-Session\` header, sandbox bearer token, and ready-to-run \`curl\` commands.`,
    '',
  ].join('\n');
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const full = url.searchParams.get('full') === '1';
  const body = full ? buildFull() : buildSummary();
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      ...polarisSchemaHeaders(),
    },
  });
}
