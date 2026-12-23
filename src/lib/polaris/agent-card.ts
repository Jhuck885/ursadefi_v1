export const POLARIS_AGENT_CARD = {
  name: 'Polaris One',
  description:
    'Invoice verification gate for enterprise accounts payable. PASS requires server-bound policy checks and a 3-of-3 document screen. Otherwise the verdict is FAIL or ESCALATE.',
  version: '1.0.0',
  provider: {
    organization: 'Ursa Holdings',
    url: 'https://www.ursadefi.com/products/polaris-one',
  },
  documentationUrl: 'https://www.ursadefi.com/products/polaris-one',
  changelogUrl: 'https://www.ursadefi.com/api/v1/polaris/changelog',
  schemaVersion: '2026-12-23.1',
  supportedInterfaces: [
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
  ],
} as const;
