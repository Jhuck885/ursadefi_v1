export const POLARIS_AGENT_CARD = {
  name: 'Polaris One',
  description:
    'Visual & policy verification gate for AI agentic transactions across ERP (SAP), CRM (Salesforce), AP invoices, payments, and browser agents. Powered by Polaris-VLM (Google Gemma 4 Apache 2.0) + deterministic policy rules returning PASS, FAIL, or ESCALATE.',
  version: '1.1.0',
  provider: {
    organization: 'Ursa Holdings',
    url: 'https://www.ursadefi.com/products/polaris-one',
  },
  documentationUrl: 'https://www.ursadefi.com/products/polaris-one',
  changelogUrl: 'https://www.ursadefi.com/api/v1/polaris/changelog',
  schemaVersion: '2026-12-23.2',
  supportedInterfaces: [
    {
      url: 'https://www.ursadefi.com/api/v1/polaris/scan',
      protocolBinding: 'HTTP+JSON',
      protocolVersion: '1.0',
    },
    {
      url: 'https://www.ursadefi.com/api/v1/polaris/verify',
      protocolBinding: 'HTTP+JSON',
      protocolVersion: '1.0',
    },
    {
      url: 'https://www.ursadefi.com/api/v1/polaris/mcp',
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
      description: 'Polaris One tenant API key. The public demo key is limited to sample fixtures on MCP.',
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
      name: 'Scan agentic transaction',
      description: 'Scan an AI agentic transaction across SAP, Salesforce, AP, payments, or browser UIs using Polaris-VLM (Gemma 4 Apache 2.0) and deterministic policy rules.',
      tags: ['vlm', 'gemma-4', 'erp', 'crm', 'guardrail'],
    },
    {
      id: 'escalation-status',
      name: 'Check human escalation status',
      description: 'Poll an ESCALATE case_id so a waiting agent can automatically proceed on APPROVED or abort on REJECTED.',
      tags: ['escalation', 'human-in-the-loop'],
    },
  ],
} as const;
