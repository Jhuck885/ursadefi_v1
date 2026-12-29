export function buildPolarisAgentCard(origin = 'https://www.ursadefi.com', standalone = false) {
  const base = origin.replace(/\/+$/, '');
  const docsUrl = standalone ? `${base}/whitepaper` : `${base}/products/polaris-one`;
  const providerUrl = standalone ? base : `${base}/products/polaris-one`;

  return {
    name: 'Polaris One',
    description:
      'Multimodal verification & execution guardrail for enterprise AI agents (SAP, Salesforce, AP, and payment rails). Combines deterministic L1 policy checks, self-hosted Apache 2.0 Google Gemma 4 E4B QLoRA VLM + 3-of-3 document consensus, human escalation resume, and Ed25519 signed receipts.',
    version: '1.1.0',
    url: `${base}/api/v1/polaris/a2a`,
    provider: {
      organization: standalone ? 'Polaris One (Ursa Holdings)' : 'Ursa Holdings',
      url: providerUrl,
    },
    documentationUrl: docsUrl,
    changelogUrl: `${base}/api/v1/polaris/changelog`,
    schemaVersion: '2026-12-23.2',
    supportedInterfaces: [
      {
        url: `${base}/api/v1/polaris/a2a`,
        protocolBinding: 'JSONRPC',
        protocolVersion: '1.0',
      },
      {
        url: `${base}/api/v1/polaris/a2a`,
        protocolBinding: 'JSONRPC',
        protocolVersion: '0.3',
      },
      {
        url: `${base}/api/v1/polaris/scan`,
        protocolBinding: 'HTTP+JSON',
        protocolVersion: '1.0',
      },
      {
        url: `${base}/api/v1/polaris/verify`,
        protocolBinding: 'HTTP+JSON',
        protocolVersion: '1.0',
      },
      {
        url: `${base}/api/v1/polaris/mcp`,
        protocolBinding: 'JSONRPC',
        protocolVersion: '1.0',
      },
    ],
    capabilities: {
      streaming: false,
      pushNotifications: false,
    },
    defaultInputModes: ['application/json'],
    defaultOutputModes: ['application/json'],
    securitySchemes: {
      bearer: {
        type: 'http',
        scheme: 'bearer',
        description:
          'Polaris One tenant API key. Public sandbox key `polaris_demo_sandbox` works for zero-signup testing with X-Polaris-Demo-Session scoping.',
      },
    },
    securityRequirements: [{ bearer: [] }],
    skills: [
      {
        id: 'verify-invoice',
        name: 'Verify invoice',
        description: 'Check an invoice against the buyer policy and return a signed PASS, FAIL, or ESCALATE receipt.',
        tags: ['invoice', 'accounts-payable', 'verification'],
      },
      {
        id: 'consume-receipt',
        name: 'Consume receipt',
        description: 'Consume a single-use PASS receipt before payment.',
        tags: ['receipt', 'idempotency'],
      },
      {
        id: 'policy-summary',
        name: 'Policy summary',
        description: 'Read the authenticated tenant policy summary.',
        tags: ['policy'],
      },
      {
        id: 'scan-transaction',
        name: 'Scan agentic transaction (Live Gemma 4 VLM)',
        description:
          'Universal multimodal verification gate for SAP, Salesforce, AP, payment, and browser-agent transactions powered by self-hosted Apache 2.0 Google Gemma 4 E4B QLoRA with fail-closed human escalation.',
        tags: ['vlm', 'gemma-4', 'erp', 'crm', 'guardrail'],
      },
      {
        id: 'escalation-status',
        name: 'Check human escalation status',
        description:
          'Poll an ESCALATE case_id so a waiting agent can automatically proceed on APPROVED or abort on REJECTED.',
        tags: ['escalation', 'human-in-the-loop'],
      },
    ],
  } as const;
}

export const POLARIS_AGENT_CARD = buildPolarisAgentCard('https://www.ursadefi.com', false);
