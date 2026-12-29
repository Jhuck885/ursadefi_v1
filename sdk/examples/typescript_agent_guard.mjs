// Run with Node 22+: node sdk/examples/typescript_agent_guard.mjs
// Demonstrates zero-signup sandbox scan, fail-closed block, and public Ed25519 receipt verification.

const BASE_URL = 'https://polarisone.xyz';

async function main() {
  const sbxRes = await fetch(`${BASE_URL}/api/v1/polaris/sandbox`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const sbx = await sbxRes.json();

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${sbx.bearer_token}`,
    'X-Polaris-Demo-Session': sbx.session_id,
  };

  const cleanRes = await fetch(`${BASE_URL}/api/v1/polaris/scan`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      policy_id: sbx.policy_id,
      idempotency_key: `js_${Date.now()}_clean`,
      domain: 'erp_sap',
      agent_id: 'ts-agent-example',
      action_type: 'approve_invoice',
      counterparty: 'Northstar Logistics LLC',
      destination: 'ACH-021000021-4821',
      amount_minor: 42800,
      currency: 'USD',
      claim_summary: 'Approve SAP invoice within policy cap',
      scenario_id: 'clean',
    }),
  });
  const clean = await cleanRes.json();
  console.log('Clean verdict:', clean.receipt.verdict, 'allowed:', clean.allowed_to_execute);

  const verifyRes = await fetch(`${BASE_URL}/api/v1/polaris/receipts/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ receipt: clean.receipt }),
  });
  const verified = await verifyRes.json();
  console.log('Ed25519 signature valid:', verified.valid_signature, 'key_id:', verified.key_id);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
