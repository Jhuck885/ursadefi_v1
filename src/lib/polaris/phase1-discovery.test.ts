import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { GET as getAgentCard } from '@/app/api/v1/polaris/agent-card/route';
import { GET as getLlms } from '@/app/api/v1/polaris/llms/route';
import { POST as verifyReceiptRoute } from '@/app/api/v1/polaris/receipts/verify/route';
import { GET as getSandbox } from '@/app/api/v1/polaris/sandbox/route';
import { POST as postVerify } from '@/app/api/v1/polaris/verify/route';
import { DEMO_SANDBOX_KEY } from './demo-public';
import { scenarioRequest } from './fixtures';
import { resetPolarisDemo } from './runtime';

beforeEach(() => {
  resetPolarisDemo({ seedVelocity: true });
});

describe('Phase 1 Polaris One standalone domain discovery & receipt verifier', () => {
  it('serves host-aware Agent Card and clean Polaris One llms.txt on polarisone.xyz', async () => {
    const res = await getAgentCard(
      new Request('https://polarisone.xyz/.well-known/polaris-agent-card.json', {
        headers: { host: 'polarisone.xyz' },
      }),
    );
    expect(res.status).toBe(200);
    const card = (await res.json()) as {
      documentationUrl: string;
      changelogUrl: string;
      supportedInterfaces: Array<{ url: string }>;
    };
    expect(card.documentationUrl).toBe('https://polarisone.xyz/whitepaper');
    expect(card.changelogUrl).toBe('https://polarisone.xyz/api/v1/polaris/changelog');
    expect(card.supportedInterfaces.every((entry) => entry.url.startsWith('https://polarisone.xyz/'))).toBe(true);

    const llmsRes = await getLlms(new Request('https://polarisone.xyz/api/v1/polaris/llms?full=1'));
    expect(llmsRes.status).toBe(200);
    const llmsText = await llmsRes.text();
    expect(llmsText).toContain('https://polarisone.xyz/verify');
    expect(llmsText).toContain('https://polarisone.xyz/compare');
    expect(llmsText).not.toContain('Ursa Invoice');
  });

  it('verifies a signed receipt and rejects 1-cent payload tampering via POST /api/v1/polaris/receipts/verify', async () => {
    const verifyInvoiceRes = await postVerify(
      new Request('https://polarisone.xyz/api/v1/polaris/verify', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(scenarioRequest('clean')),
      }),
    );
    expect(verifyInvoiceRes.status).toBe(200);
    const receipt = (await verifyInvoiceRes.json()) as Record<string, unknown>;

    const okCheck = await verifyReceiptRoute(
      new Request('https://polarisone.xyz/api/v1/polaris/receipts/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(receipt),
      }),
    );
    expect(okCheck.status).toBe(200);
    const okJson = (await okCheck.json()) as { valid_signature: boolean; usable: boolean; alg: string };
    expect(okJson.valid_signature).toBe(true);
    expect(okJson.usable).toBe(true);
    expect(okJson.alg).toBe('Ed25519');

    const tampered = { ...receipt, amount_minor: Number(receipt.amount_minor ?? 0) + 1 };
    const badCheck = await verifyReceiptRoute(
      new Request('https://polarisone.xyz/api/v1/polaris/receipts/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tampered),
      }),
    );
    expect(badCheck.status).toBe(200);
    const badJson = (await badCheck.json()) as { valid_signature: boolean; usable: boolean };
    expect(badJson.valid_signature).toBe(false);
    expect(badJson.usable).toBe(false);
  });

  it('issues zero-signup sandbox config matched to polarisone.xyz host', async () => {
    const res = await getSandbox(
      new Request('https://polarisone.xyz/api/v1/polaris/sandbox', {
        headers: { host: 'polarisone.xyz' },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { bearer_token: string; endpoints: { mcp: string; verify_receipt: string } };
    expect(body.bearer_token).toBe(DEMO_SANDBOX_KEY);
    expect(body.endpoints.mcp).toBe('https://polarisone.xyz/api/v1/polaris/mcp');
    expect(body.endpoints.verify_receipt).toBe('https://polarisone.xyz/api/v1/polaris/receipts/verify');
  });
});
