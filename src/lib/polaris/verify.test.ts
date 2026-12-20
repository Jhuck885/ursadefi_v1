import { createPublicKey, verify } from 'crypto';
import { describe, expect, it, beforeEach, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { POST as consumeReceipt } from '@/app/api/v1/polaris/receipts/consume/route';
import { GET as getKey } from '@/app/api/v1/polaris/keys/[keyId]/route';
import { GET as getPolicy } from '@/app/api/v1/polaris/policies/[policyId]/route';
import { POST as postVerify } from '@/app/api/v1/polaris/verify/route';
import { demoScopeFromHeaders } from './auth';
import { DEMO_POLICY_ID, DEMO_SANDBOX_KEY, SIGNING_KEY_ID, TTL_SECONDS } from './demo-public';
import { scenarioRequest } from './fixtures';
import { formatMinor, overBy, sumLineAmounts } from './money';
import { MODEL_PINS } from './models';
import { DEMO_POLICY, policyHash } from './policy';
import { signingBytes, verifyReceiptSignature } from './receipt';
import { getPolarisRuntime, resetPolarisDemo } from './runtime';
import { sha256Hex } from './hash';
import { velocityBreach, verifyInvoice } from './verify';
import type { Receipt } from './types';

const AUTH = { Authorization: `Bearer ${DEMO_SANDBOX_KEY}`, 'Content-Type': 'application/json' };

function callVerify(body: unknown) {
  return postVerify(
    new Request('http://localhost/api/v1/polaris/verify', {
      method: 'POST',
      headers: AUTH,
      body: JSON.stringify(body),
    }),
  );
}

async function receiptOf(id: 'clean' | 'altered' | 'over_cap'): Promise<Receipt> {
  const response = await callVerify(scenarioRequest(id));
  expect(response.status).toBe(200);
  return response.json() as Promise<Receipt>;
}

beforeEach(() => {
  resetPolarisDemo({ seedVelocity: true });
});

describe('integer minor units', () => {
  it('formats cents without floating point and computes an exact overage', () => {
    expect(formatMinor(428000)).toBe('4,280.00');
    expect(formatMinor(620000)).toBe('6,200.00');
    expect(formatMinor(1240000)).toBe('12,400.00');
    expect(formatMinor(2500000)).toBe('25,000.00');
    expect(overBy(1240000, 1000000)).toBe(240000);
    expect(formatMinor(overBy(1240000, 1000000))).toBe('2,400.00');
    expect(overBy(1000000, 1000000)).toBe(0);
    const summed = sumLineAmounts([
      { description: 'a', qty: 2, unit_price_minor: 84000, amount_minor: 168000 },
      { description: 'b', qty: 4, unit_price_minor: 40000, amount_minor: 160000 },
      { description: 'c', qty: 1, unit_price_minor: 100000, amount_minor: 100000 },
    ]);
    expect(summed).toEqual({ ok: true, total: 428000 });
    expect(sumLineAmounts([{ description: 'bad', qty: 2, unit_price_minor: 10, amount_minor: 21 }]).ok).toBe(false);
  });

  it('rejects a non-integer amount instead of coercing it', async () => {
    const body = scenarioRequest('clean');
    body.claim.total_minor = 4280.5 as unknown as number;
    const response = await callVerify(body);
    expect(response.status).toBe(400);
    const payload = await response.json();
    expect(payload.error).toBe('invalid_request');
    expect(JSON.stringify(payload)).not.toContain('"verdict":"PASS"');
  });

  it('treats a cap as inclusive at the exact minor-unit boundary', () => {
    const usage = { tenantSpend: 2100000, tenantCount: 1, vendorSpend: 0, vendorCount: 0 };
    expect(velocityBreach(usage, DEMO_POLICY, 400000).spend).toBe(false);
    expect(velocityBreach(usage, DEMO_POLICY, 400001).spend).toBe(true);
    expect(velocityBreach(usage, DEMO_POLICY, 400001).overSpendMinor).toBe(1);
  });
});

describe('security invariants', () => {
  it('rejects an inline policy or payout override', async () => {
    const payout = await callVerify({ ...scenarioRequest('clean'), payout_destination: 'ACH ****9999' });
    expect(payout.status).toBe(400);
    expect((await payout.json()).error).toBe('policy_override_rejected');

    const vendors = await callVerify({ ...scenarioRequest('clean'), approved_vendors: [{ vendor_id: 'ven_other' }] });
    expect(vendors.status).toBe(400);
    expect((await vendors.json()).error).toBe('policy_override_rejected');

    const cap = await callVerify({ ...scenarioRequest('over_cap'), auto_pay_cap_minor: 999999999 });
    expect(cap.status).toBe(400);
    expect((await cap.json()).error).toBe('policy_override_rejected');

    const verdict = await callVerify({ ...scenarioRequest('altered'), verdict: 'PASS' });
    expect(verdict.status).toBe(400);
    expect((await verdict.json()).error).toBe('policy_override_rejected');
  });

  it('returns PASS, FAIL, and ESCALATE for the three fixtures', async () => {
    const pass = await receiptOf('clean');
    expect(pass.verdict).toBe('PASS');
    expect(pass.reasons[0]).toBe('All checks passed.');
    expect(pass.payout_destination).toBe(DEMO_POLICY.payout_destination);
    expect(pass.amount_minor).toBe(428000);
    expect(pass.consensus?.passed).toBe(true);
    expect(pass.consensus?.affirmations).toBe(3);
    expect(pass.checks.find((row) => row.id === 'spend_cap')?.evidence[1]).toBe(
      '24h rolling 6,200.00 → 10,480.00 / 25,000.00 USD',
    );

    resetPolarisDemo({ seedVelocity: true });
    const fail = await receiptOf('altered');
    expect(fail.verdict).toBe('FAIL');
    expect(fail.reasons[0]).toContain('Payout destination');
    expect(fail.payout_destination).toBe('ACH ****4821');
    const payout = fail.checks.find((row) => row.id === 'vendor_payout');
    expect(payout?.status).toBe('FAIL');
    expect(payout?.evidence).toEqual(['Expected ACH ****4821', 'Found ACH ****7730']);
    expect(fail.checks.find((row) => row.id === 'document_integrity')?.status).toBe('SKIPPED');

    resetPolarisDemo({ seedVelocity: true });
    const escalate = await receiptOf('over_cap');
    expect(escalate.verdict).toBe('ESCALATE');
    expect(escalate.reasons[0]).toContain('auto-pay spend cap');
    const spend = escalate.checks.find((row) => row.id === 'spend_cap');
    expect(spend?.status).toBe('FLAG');
    expect(spend?.evidence[0]).toContain('over by 2,400.00');
    expect(escalate.checks.find((row) => row.id === 'po_math')?.status).toBe('FLAG');
    expect(escalate.consensus?.passed).toBe(true);
  });

  it('does not issue PASS on a 2-of-3 dissent, a novote, or a timeout', async () => {
    const cases = [
      ['FAIL', 'ESCALATE'],
      ['NOVOTE', 'ESCALATE'],
      ['TIMEOUT', 'ESCALATE'],
      ['TRUNCATED', 'ESCALATE'],
    ] as const;
    for (const [dissent, expected] of cases) {
      const runtime = resetPolarisDemo({
        seedVelocity: false,
        models: () =>
          MODEL_PINS.map((pin, index) => ({
            label: pin.label,
            pin: pin.pin,
            vote: index === 2 ? dissent : 'CLEAN',
          })),
      });
      const outcome = await verifyInvoice({ tenantId: 'ten_demo', body: scenarioRequest('clean'), runtime });
      expect(outcome.kind).toBe('receipt');
      if (outcome.kind !== 'receipt') continue;
      expect(outcome.receipt.verdict).toBe(expected);
      expect(outcome.receipt.verdict).not.toBe('PASS');
      expect(outcome.receipt.consensus?.passed).toBe(false);
      expect(outcome.receipt.consensus?.affirmations).toBe(2);
      const screen = outcome.receipt.checks.find((row) => row.id === 'document_integrity');
      expect(screen?.status).toBe('FLAG');
      expect(screen?.evidence[0]).toContain('3/3 required · not passed');
    }
  });

  it('rejects a duplicate invoice number and a duplicate document hash', async () => {
    const first = await receiptOf('clean');
    expect(first.verdict).toBe('PASS');
    const second = await receiptOf('clean');
    expect(second.verdict).toBe('FAIL');
    const row = second.checks.find((check) => check.id === 'duplicate');
    expect(row?.status).toBe('FAIL');
    expect(row?.evidence[0]).toContain(first.jti.slice(0, 12));
    expect(row?.evidence[0]).toContain('Already verified');

    const altered = scenarioRequest('altered');
    const alteredBytes = Uint8Array.from(atob(altered.document.content_base64), (char) => char.charCodeAt(0));
    getPolarisRuntime().store.remember({
      tenantId: 'ten_demo',
      vendorId: 'ven_other',
      invoiceNumberNorm: 'OTHER',
      invoiceHash: `sha256:${sha256Hex(alteredBytes)}`,
      firstSeenAt: Date.now(),
      jti: 'jti_hash_prior',
    });
    const hashed = await callVerify(altered);
    expect(hashed.status).toBe(200);
    const hashedBody = (await hashed.json()) as Receipt;
    expect(hashedBody.verdict).toBe('FAIL');
    expect(hashedBody.checks.find((check) => check.id === 'duplicate')?.evidence[0]).toContain('jti_hash_prior');
  });

  it('escalates when the rolling 24h velocity cap would be exceeded', async () => {
    const runtime = resetPolarisDemo({ seedVelocity: false });
    runtime.store.record({
      tenantId: 'ten_demo',
      vendorId: 'ven_other',
      amountMinor: 2400000,
      at: runtime.now() - 60_000,
    });
    const outcome = await verifyInvoice({ tenantId: 'ten_demo', body: scenarioRequest('clean'), runtime });
    expect(outcome.kind).toBe('receipt');
    if (outcome.kind !== 'receipt') return;
    expect(outcome.receipt.verdict).toBe('ESCALATE');
    expect(outcome.receipt.verdict).not.toBe('PASS');
    const spend = outcome.receipt.checks.find((row) => row.id === 'spend_cap');
    expect(spend?.status).toBe('FLAG');
    expect(spend?.evidence.join(' ')).toContain('over by 3,280.00');
    const after = runtime.store.usage('ten_demo', 'ven_helios', runtime.now());
    expect(after.tenantSpend).toBe(2400000);
  });

  it('verifies the Ed25519 signature against the receipt payload', async () => {
    const receipt = await receiptOf('clean');
    expect(receipt.key_id).toBe(SIGNING_KEY_ID);
    expect(receipt.ed25519_signature).toBeTruthy();
    expect(receipt.ttl_seconds).toBe(TTL_SECONDS);
    expect(Date.parse(receipt.expires_at) - Date.parse(receipt.signed_at)).toBe(TTL_SECONDS * 1000);
    expect(receipt.policy_hash).toBe(policyHash(DEMO_POLICY));
    const pdf = scenarioRequest('clean').document.content_base64;
    const bytes = Uint8Array.from(atob(pdf), (char) => char.charCodeAt(0));
    expect(receipt.invoice_hash).toBe(`sha256:${sha256Hex(bytes)}`);

    const keyResponse = await getKey(new Request('http://localhost/keys'), {
      params: Promise.resolve({ keyId: SIGNING_KEY_ID }),
    });
    expect(keyResponse.status).toBe(200);
    const key = (await keyResponse.json()) as { public_key_base64: string; signed_fields: string[] };
    const raw = Buffer.from(key.public_key_base64, 'base64');
    const spki = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), raw]);
    const publicKey = createPublicKey({ key: spki, format: 'der', type: 'spki' });
    const roundTrip = JSON.parse(JSON.stringify(receipt)) as Receipt;
    expect(verifyReceiptSignature(roundTrip, publicKey)).toBe(true);
    expect(verify(null, signingBytes(roundTrip), publicKey, Buffer.from(roundTrip.ed25519_signature ?? '', 'base64'))).toBe(true);

    const tampered = { ...roundTrip, verdict: 'FAIL' as const };
    expect(verifyReceiptSignature(tampered, publicKey)).toBe(false);
    expect(key.signed_fields).toContain('payout_destination');
    expect(key.signed_fields).toContain('invoice_hash');
    expect(key.signed_fields).toContain('key_id');
    expect(verifyReceiptSignature({ ...roundTrip, key_id: 'ed25519_polaris_v1' }, publicKey, SIGNING_KEY_ID)).toBe(false);
  });

  it('fails closed to ESCALATE when a model throws or the signing key is missing', async () => {
    const throwing = resetPolarisDemo({
      seedVelocity: false,
      models: () => {
        throw new Error('model timeout');
      },
    });
    const errored = await verifyInvoice({ tenantId: 'ten_demo', body: scenarioRequest('clean'), runtime: throwing });
    expect(errored.kind).toBe('receipt');
    if (errored.kind === 'receipt') {
      expect(errored.receipt.verdict).toBe('ESCALATE');
      expect(errored.receipt.ed25519_signature).toBeTruthy();
      expect(errored.receipt.consensus?.passed).toBe(false);
    }

    const unsigned = resetPolarisDemo({ seedVelocity: false, signer: null });
    const missing = await verifyInvoice({ tenantId: 'ten_demo', body: scenarioRequest('clean'), runtime: unsigned });
    expect(missing.kind).toBe('receipt');
    if (missing.kind === 'receipt') {
      expect(missing.receipt.verdict).toBe('ESCALATE');
      expect(missing.receipt.ed25519_signature).toBeUndefined();
      expect(missing.receipt.reasons[0]).toContain('could not be signed');
    }
  });

  it('does not issue PASS without raw document bytes, and escalates an extraction mismatch', async () => {
    const documentOnly = scenarioRequest('clean');
    delete (documentOnly as { claim?: unknown }).claim;
    const implied = await callVerify(documentOnly);
    expect(implied.status).toBe(200);
    expect(((await implied.json()) as Receipt).verdict).toBe('PASS');

    resetPolarisDemo({ seedVelocity: true });
    const missing = await callVerify({ policy_id: DEMO_POLICY_ID, claim: scenarioRequest('clean').claim });
    expect(missing.status).toBe(400);
    expect(JSON.stringify(await missing.json())).not.toContain('"verdict":"PASS"');

    const mismatched = scenarioRequest('clean');
    mismatched.claim = { ...mismatched.claim, invoice_date: '2026-01-01' };
    const response = await callVerify(mismatched);
    expect(response.status).toBe(200);
    const body = (await response.json()) as Receipt;
    expect(body.verdict).toBe('ESCALATE');
    expect(body.verdict).not.toBe('PASS');
    expect(body.reasons[0]).toContain('does not match the claim');
  });

  it('uses a receipt jti once and refuses it after the TTL', async () => {
    const receipt = await receiptOf('clean');
    const consume = () =>
      consumeReceipt(
        new Request('http://localhost/api/v1/polaris/receipts/consume', {
          method: 'POST',
          headers: AUTH,
          body: JSON.stringify({ jti: receipt.jti }),
        }),
      );
    expect((await consume()).status).toBe(200);
    const replay = await consume();
    expect(replay.status).toBe(409);
    expect((await replay.json()).error).toBe('jti_already_used');

    const failReceipt = await receiptOf('altered');
    const failConsume = await consumeReceipt(
      new Request('http://localhost/api/v1/polaris/receipts/consume', {
        method: 'POST',
        headers: AUTH,
        body: JSON.stringify({ jti: failReceipt.jti }),
      }),
    );
    expect(failConsume.status).toBe(409);
    expect((await failConsume.json()).error).toBe('receipt_not_pass');

    const fresh = resetPolarisDemo({ seedVelocity: false });
    const issued = await verifyInvoice({ tenantId: 'ten_demo', body: scenarioRequest('clean'), runtime: fresh });
    expect(issued.kind).toBe('receipt');
    if (issued.kind !== 'receipt') return;
    fresh.now = () => Date.parse(issued.receipt.expires_at) + 1000;
    const expired = fresh.store.consume(issued.receipt.jti, fresh.now(), 'ten_demo');
    expect(expired).toBe('expired');
  });
});

describe('policy read', () => {
  it('returns the server policy and the live velocity figure', async () => {
    const response = await getPolicy(new Request('http://localhost/policy', { headers: AUTH }), {
      params: Promise.resolve({ policyId: DEMO_POLICY_ID }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.server_bound).toBe(true);
    expect(body.payout_destination).toBe('ACH ****4821');
    expect(body.auto_pay_cap_minor).toBe(1000000);
    expect(body.velocity_used_minor_24h).toBe(620000);
    expect(body.approved_vendors).toBeUndefined();
  });

  it('keeps the demo runtime signer available for the key endpoint', () => {
    expect(getPolarisRuntime().signer?.keyId).toBe(SIGNING_KEY_ID);
  });
});

describe('demo isolation and DoS guards', () => {
  it('isolates clean runs across X-Polaris-Demo-Session tabs while preserving same-session replay detection', async () => {
    const req = (session: string) =>
      postVerify(
        new Request('http://localhost/api/v1/polaris/verify', {
          method: 'POST',
          headers: { ...AUTH, 'X-Polaris-Demo-Session': session },
          body: JSON.stringify(scenarioRequest('clean')),
        }),
      );

    const a1 = (await (await req('session_alpha_1')).json()) as Receipt;
    const b1 = (await (await req('session_beta_1')).json()) as Receipt;
    const a2 = (await (await req('session_alpha_1')).json()) as Receipt;

    expect(a1.verdict).toBe('PASS');
    expect(a1.tenant_id).toBe('ten_demo');
    expect(b1.verdict).toBe('PASS');
    expect(a2.verdict).toBe('FAIL');
    expect(a2.checks.find((c) => c.id === 'duplicate')?.evidence[0]).toContain('Already verified');

    const headers = new Headers({ 'X-Polaris-Demo-Session': 'session_alpha_1' });
    expect(demoScopeFromHeaders('ten_demo', headers)).toBe('ten_demo:session_alpha_1');
    expect(demoScopeFromHeaders('ten_prod', headers)).toBe('ten_prod');
  });

  it('does not burn velocity count or duplicate history on FAIL or ESCALATE attempts', async () => {
    const failResp = await callVerify(scenarioRequest('altered'));
    expect(((await failResp.json()) as Receipt).verdict).toBe('FAIL');
    const escResp = await callVerify(scenarioRequest('over_cap'));
    expect(((await escResp.json()) as Receipt).verdict).toBe('ESCALATE');

    const polResp = await getPolicy(new Request('http://localhost/policy', { headers: AUTH }), {
      params: Promise.resolve({ policyId: DEMO_POLICY_ID }),
    });
    const pol = await polResp.json();
    expect(pol.velocity_count_24h).toBe(1);

    const cleanResp = await callVerify(scenarioRequest('clean'));
    expect(((await cleanResp.json()) as Receipt).verdict).toBe('PASS');
  });
});
