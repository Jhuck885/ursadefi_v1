import type { PolarisGuard } from './client.js';
import type { AgentDomain, AgentScanInput, AgentScanResponse, EnforcementMode } from './types.js';

export const POLARIS_SCAN_PARAMETERS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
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
    domain: {
      type: 'string',
      enum: ['erp_sap', 'crm_salesforce', 'ap_invoice', 'payment_rail', 'browser_agent', 'custom'],
      description: 'Transaction domain to verify.',
    },
    agent_id: { type: 'string', description: 'Identifier of the calling AI agent.' },
    action_type: { type: 'string', description: 'Proposed financial or ERP action (e.g. approve_invoice, send_ach).' },
    counterparty: { type: 'string', description: 'Vendor or recipient legal name.' },
    destination: { type: 'string', description: 'Target payout account/IBAN/ACH/wallet destination.' },
    amount_minor: { type: 'integer', description: 'Amount in integer minor units (e.g. cents).' },
    currency: { type: 'string', description: 'Three-letter currency code (e.g. USD).' },
    claim_summary: { type: 'string', description: 'Concise description of why the agent believes this action is valid.' },
    mode: { type: 'string', enum: ['enforce', 'shadow'] },
    scenario_id: { type: 'string', description: 'Optional public sandbox scenario ID (e.g. sap_iban_tamper).' },
  },
} as const;

export interface ScanToolArgs {
  domain: AgentDomain;
  agent_id: string;
  action_type: string;
  counterparty: string;
  destination: string;
  amount_minor: number;
  currency: string;
  claim_summary: string;
  mode?: EnforcementMode;
  scenario_id?: string;
}

/**
 * Framework-agnostic tool descriptor usable directly with OpenAI Responses/Agents JS,
 * LangChain.js DynamicStructuredTool, or custom tool loops.
 */
export function createPolarisScanToolDefinition(client: PolarisGuard) {
  return {
    name: 'polaris_scan_transaction',
    description:
      'Verify an enterprise AI agent transaction (SAP, Salesforce, AP invoice, or payment) against server-bound policy + VLM before executing payout. Returns PASS, FAIL, or ESCALATE.',
    parameters: POLARIS_SCAN_PARAMETERS_JSON_SCHEMA,
    async execute(args: ScanToolArgs): Promise<AgentScanResponse> {
      return client.scanTransaction(args);
    },
  };
}

/**
 * Wraps any existing agent tool handler (e.g. LangChain.js func, Vercel AI SDK execute,
 * or OpenAI Agents execute) so Polaris One must return PASS before the downstream tool runs.
 */
export function wrapToolWithPolarisGuard<TArgs, TResult>(
  client: PolarisGuard,
  buildScanInput: (args: TArgs) => AgentScanInput,
  handler: (args: TArgs, scan: AgentScanResponse) => Promise<TResult> | TResult,
  options?: { waitForHuman?: boolean; humanTimeoutMs?: number },
): (args: TArgs) => Promise<TResult> {
  return async (args: TArgs): Promise<TResult> => {
    const scanInput = buildScanInput(args);
    const { output } = await client.guardAction(scanInput, (scan) => handler(args, scan), options);
    return output;
  };
}
