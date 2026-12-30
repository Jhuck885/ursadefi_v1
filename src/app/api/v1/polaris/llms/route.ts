import { POLARIS_SCHEMA_VERSION, polarisSchemaHeaders } from '@/lib/polaris/changelog';
import { polarisOpenApiSha256 } from '@/lib/polaris/openapi-hash';
import { POLARIS_FAQS } from '@/lib/polaris/seo';
import { POLARIS_WHITEPAPER_DATE } from '@/lib/polaris/whitepaper';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BASE = 'https://polarisone.xyz';

function buildSummary(): string {
  return [
    '# PolarisOne',
    '',
    '> Like Cloudflare in front of websites, PolarisOne sits in front of enterprise ERP, accounts payable (AP), and AI-agent payment rails—blocking tampered invoices, swapped IBANs, BEC bank-change fraud, and visual prompt injections before money moves, without replacing your ERP or taking custody of funds. Every verdict (PASS, FAIL, or ESCALATE) emits a canonical 22-field Ed25519 signed receipt (600s TTL, single-use jti).',
    '',
    `Publisher: PolarisOne Engineering (Ursa Holdings) | Updated: ${POLARIS_WHITEPAPER_DATE} | Schema version: ${POLARIS_SCHEMA_VERSION} | OpenAPI SHA-256: ${polarisOpenApiSha256()}`,
    'Contact & Shadow-Mode Pilots: pilots@polarisone.xyz',
    '',
    '<!-- /llms.txt is an emerging convention (https://llmstxt.org/), not an adopted standard. -->',
    '',
    '## Core Surfaces & Diligence Packs',
    `- [Live Terminal & Zero-Signup Sandbox](${BASE}/) — Interactive Payout Guard + Contract Guard workbench`,
    `- [Whitepaper & Architecture (Rev 4)](${BASE}/whitepaper) — Complete technical specification & BF16 benchmarks`,
    `- [Whitepaper PDF (Rev 4, White Background)](${BASE}/whitepaper.pdf) — Print-ready 6-page technical brief`,
    `- [Public Ed25519 Receipt Verifier](${BASE}/verify) — Free offline-compatible cryptographic receipt verification tool`,
    `- [Guardrail Comparison Matrix](${BASE}/compare) — Multimodal Payout Guard vs. text-only LLM guardrails`,
    `- [Trust, Security & Compliance Controls](${BASE}/trust) — Honest compliance scope, RLS isolation & hardening`,
    `- [Sample 14-Day Executive Catch Report (PDF)](${BASE}/sample-catch-report.pdf) — Illustrative shadow-mode CFO report`,
    `- [CISO Security Diligence Pack (PDF)](${BASE}/security-pack.pdf) — 16-question SIG-Lite / CAIQ procurement pack`,
    `- [Complete Machine-Readable Reference Corpus](/llms-full.txt) — Full specs, benchmarks, integrations & FAQ`,
    '',
    '## Platform Capabilities',
    '- **01 · Payout Guard:** Fail-closed multimodal pre-payout verification (server-bound L1 policy gate + 3-of-3 PDF consensus + self-hosted Apache 2.0 Google Gemma 4 E4B BF16 merged-LoRA VLM + 22-field Ed25519 signed receipts).',
    '- **02 · Contract Guard:** Zero-drift API contracts powered by customer-hosted `polaris-sync` CLI (three-way OpenAPI SHA-256 parity, structural diffing, HMAC-signed SSRF-safe webhooks, draft PRs without sharing source code, and daily VLM watchdog).',
    '- **CFO & AP Protection Suite:** Vendor Bank-Change Lock (SHA-256 masterfile fingerprinting + BEC lookalike domain screening), Zero-Code AP Firewall (email forwarding + Slack Block Kit / Teams Adaptive Card review alerts), and 1-Click Audit & Cyber-Insurance Vault (SHA-256 manifested proof bundles).',
    '',
    '## Verified Native BF16 Benchmarks (December 30, 2026)',
    '- Sealed 5-scenario VLM holdout (`sealed-eval-report.json`, SHA-256 `244a9f74…`): **40/40 (100%)**, 0 false approvals, 1.0 escalation recall, **p50 4.68 s / p95 5.30 s**.',
    '- Unseen external blind invoices (`blind-visual-eval-report.json`, SHA-256 `50794682…`, 60 uncontaminated invoices from `katanaml-org/invoices-donut-data-v1` `test+validation` splits): **20/20 spoofed claims caught (100%)**, **20/20 visual prompt injections caught (100%)**, 18/20 clean specificity (90%), **0 false approvals across all 100 combined evaluation cases**, **p50 7.12 s / p95 10.37 s**.',
    '',
    '## Agent, API & SDK Discovery',
    `- [Agent Card (A2A)](${BASE}/.well-known/polaris-agent-card.json)`,
    `- [MCP Server (Streamable HTTP JSON-RPC 2.0)](${BASE}/api/v1/polaris/mcp) — Official MCP Registry: xyz.polarisone/polaris-one · Glama Rated A`,
    `- [OpenAPI 3.1.0 Spec](${BASE}/polaris-openapi.json)`,
    `- [Python SDK (PyPI v1.1.0)](https://pypi.org/project/polaris-guard/) — pip install polaris-guard (LangChain, OpenAI Agents SDK, CrewAI)`,
    `- [TypeScript SDK (npm v1.1.0)](https://www.npmjs.com/package/@polarisone/guard) — npm install @polarisone/guard`,
    `- [Postman Public Sandbox Collection](https://god.gw.postman.com/run-collection/44607616-3e789d1f-9982-48ca-b393-c32cc04636bb?action=collection%2Ffork&source=rip_markdown&collection-url=entityId%3D44607616-3e789d1f-9982-48ca-b393-c32cc04636bb%26entityType%3Dcollection%26workspaceId%3D4ab9f34c-0739-47fa-b589-10fd8be4a665)`,
    `- [Universal Agentic Scan (Gemma 4 BF16 VLM + L1)](${BASE}/api/v1/polaris/scan)`,
    `- [AP Invoice Gate (3-of-3 Consensus)](${BASE}/api/v1/polaris/verify)`,
    `- [Public Ed25519 Receipt Verification](${BASE}/api/v1/polaris/receipts/verify)`,
    `- [Ed25519 Public Keys](${BASE}/api/v1/polaris/keys/ed25519_polaris_demo_v1)`,
    `- [Zero-Signup Sandbox Credentials](${BASE}/api/v1/polaris/sandbox)`,
    `- [Contract Guard Changelog](${BASE}/api/v1/polaris/changelog)`,
    `- [Contract Guard Drift Check](${BASE}/api/v1/polaris/sync/check)`,
    '',
  ].join('\n');
}

function buildFull(): string {
  const faqSection = POLARIS_FAQS.map((item) => `### ${item.q}\n${item.a}`).join('\n\n');

  return [
    buildSummary(),
    '## Architecture Layers',
    '- **L1 Deterministic Policy Gate:** Server-bound policies stored in RLS-locked Postgres (`public.polaris_policies`). Enforces vendor/payout match, PO & line-item math, duplicate locks (vendor + normalized invoice number or SHA-256 document hash), autonomous payout caps, and rolling 24-hour spend/count velocity limits. Rejects inline agent overrides with `400 policy_override_rejected`.',
    '- **L2 Multimodal Verification:** Self-hosted Apache 2.0 Google Gemma 4 E4B native BF16 merged-LoRA VLM (`polaris-vlm-gemma4-e4b-bf16-lora`, zero Meta/Llama or PRC weights) on serverless NVIDIA GPUs (`p50 4.68 s`) for ERP/CRM/browser screenshots, plus 3-of-3 heterogeneous PDF consensus (`anthropic/claude-haiku-5.5`, `openai/gpt-5-mini`, `google/gemini-3-flash`) for uploaded AP invoice PDFs. Raw PDF bytes are never stored in Postgres.',
    '- **Canonical 22-Field Ed25519 Signed Receipts:** Every verdict emits a 600-second TTL receipt binding `verdict`, `policy_hash`, `invoice_hash`, `tenant_id`, `payout_destination`, `amount_minor`, `currency`, `jti`, `key_id`, `model_pins_hash`, and `expires_at`. Single-use `jti` consumption prevents replay attacks (`409 jti_already_used`).',
    '- **Split-Plane Zero-Trust Custody:** Plane 1 stores hash-chained metadata only (`prev_chain_hash -> chain_hash`); Plane 2 encrypts visual artifacts with AES-256-GCM using split-KEK derivation (`split-kek-v1`) and HMAC integrity.',
    '- **Contract Guard (`polaris-sync`):** Three-way OpenAPI SHA-256 pinning, deterministic structural diffing (`diffOpenApiSpecs`), AES-256-GCM encrypted SSRF-protected HMAC webhooks, customer-hosted draft PRs without sharing customer source code, and daily VLM health & flywheel maintenance.',
    '',
    '## Target Enterprise Integrations & Workflows',
    '- **ERP & AP Platforms:** SAP S/4HANA (Joule AP Agent), SAP Ariba, Oracle NetSuite, Bill.com, Coupa, QuickBooks, and custom AP queues.',
    '- **CRM & Payment Rails:** Salesforce Agentforce refunds, Stripe payouts/refunds, ACH/SEPA/Wire disbursement pipelines.',
    '- **AI Agent Frameworks:** Native zero-dependency adapters for LangChain, OpenAI Agents SDK, CrewAI, plus Streamable HTTP MCP (Claude, Cursor, Windsurf, custom agents) and A2A (`/.well-known/agent-card.json`).',
    '',
    '## MCP Client Configuration (Zero-Signup Sandbox)',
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
    '## Free 14-Day Shadow-Mode Pilot',
    `Start in read-only shadow mode (\`mode="shadow"\`, zero ERP write access, zero funds custody) by submitting the form at ${BASE}/#pilot-request or emailing pilots@polarisone.xyz. PolarisOne screens historical or live invoice traffic alongside your existing stack and delivers a signed 14-day Executive Catch Report.`,
    '',
    '## Frequently Asked Questions',
    faqSection,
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
