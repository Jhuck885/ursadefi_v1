# @polarisone/guard (TypeScript / JavaScript SDK)

Drop-in multimodal transaction verification, fail-closed human escalation resume, and cryptographic Ed25519 receipt verification SDK for **Polaris One** (`https://polarisone.xyz/`).

- **Zero runtime dependencies:** Uses native `fetch` (Node.js 18+ and modern runtimes).
- **Zero-signup sandbox:** `PolarisGuard.sandbox()` fetches a scoped sandbox session automatically.
- **Full TypeScript definitions:** Ships compiled ESM (`dist/*.js`) and `.d.ts` declarations.

## Installation

```bash
npm install @polarisone/guard
```

## Quickstart

```ts
import {
  PolarisGuard,
  createPolarisScanToolDefinition,
  wrapToolWithPolarisGuard,
} from '@polarisone/guard';

const guard = await PolarisGuard.sandbox('https://polarisone.xyz');

const scan = await guard.scanTransaction({
  domain: 'erp_sap',
  agent_id: 'sap-joule-01',
  action_type: 'approve_invoice',
  counterparty: 'Northstar Logistics LLC',
  destination: 'ACH-021000021-4821',
  amount_minor: 42800,
  currency: 'USD',
  claim_summary: 'Approve SAP vendor invoice within policy cap',
  scenario_id: 'clean',
});

const verified = await guard.verifyReceipt(scan.receipt);
console.log(scan.receipt.verdict, verified.valid_signature);
```

## Documentation & Trust

- Product & Live Sandbox: `https://polarisone.xyz/`
- Public Receipt Verifier: `https://polarisone.xyz/verify`
- Trust, Security & Data Handling: `https://polarisone.xyz/trust`
- Remote MCP Endpoint: `https://polarisone.xyz/api/v1/polaris/mcp`
