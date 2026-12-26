import { polarisJson } from '@/lib/polaris/http';
import { SIGNED_FIELDS, verifyReceiptSignature } from '@/lib/polaris/receipt';
import { publicKeyForId } from '@/lib/polaris/signing';
import type { Receipt } from '@/lib/polaris/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasReceiptShape(value: Record<string, unknown>): boolean {
  return (
    typeof value.verdict === 'string' &&
    typeof value.verdict_id === 'string' &&
    typeof value.policy_id === 'string' &&
    typeof value.policy_hash === 'string' &&
    typeof value.invoice_hash === 'string' &&
    typeof value.jti === 'string' &&
    typeof value.expires_at === 'string' &&
    typeof value.key_id === 'string' &&
    typeof value.ed25519_signature === 'string'
  );
}

/**
 * Public, zero-auth cryptographic receipt verifier.
 * Verifies Ed25519 signatures over the 22 canonical SIGNED_FIELDS without holding customer funds or tenant secrets.
 */
export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return polarisJson({ error: 'invalid_json', message: 'Request body must be valid JSON.' }, 400);
  }

  const candidate = isRecord(raw) && isRecord(raw.receipt) ? raw.receipt : raw;
  if (!isRecord(candidate) || !hasReceiptShape(candidate)) {
    return polarisJson(
      {
        error: 'invalid_receipt',
        message: 'Provide a full signed Polaris One receipt JSON object containing key_id and ed25519_signature.',
      },
      400,
    );
  }

  const receipt = candidate as Receipt;
  const keyId = receipt.key_id ?? '';
  const signer = publicKeyForId(keyId);
  if (!signer) {
    return polarisJson(
      {
        valid_signature: false,
        expired: true,
        key_id: keyId,
        alg: 'Ed25519',
        verdict: receipt.verdict,
        jti: receipt.jti,
        detail: `Unknown or unconfigured signing key_id '${keyId}'.`,
      },
      404,
    );
  }

  let validSignature = false;
  try {
    validSignature = verifyReceiptSignature(receipt, signer.publicKey, signer.keyId);
  } catch {
    validSignature = false;
  }

  const expiresMs = Date.parse(receipt.expires_at);
  const expired = !Number.isFinite(expiresMs) || expiresMs <= Date.now();

  return polarisJson({
    valid_signature: validSignature,
    expired,
    usable: validSignature && !expired && receipt.verdict === 'PASS',
    key_id: signer.keyId,
    alg: 'Ed25519',
    public_key_base64: signer.publicKeyRaw.toString('base64'),
    signed_fields: SIGNED_FIELDS,
    verdict: receipt.verdict,
    verdict_id: receipt.verdict_id,
    jti: receipt.jti,
    policy_id: receipt.policy_id,
    policy_hash: receipt.policy_hash,
    invoice_hash: receipt.invoice_hash,
    amount_minor: receipt.amount_minor,
    currency: receipt.currency,
    payout_destination: receipt.payout_destination,
    expires_at: receipt.expires_at,
    detail: validSignature
      ? expired
        ? 'Ed25519 signature is valid, but this receipt TTL has expired.'
        : 'Ed25519 signature verified against canonical 22-field payload.'
      : 'Ed25519 signature mismatch — receipt fields were altered or signature is invalid.',
  });
}
