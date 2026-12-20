import { createHash, createPrivateKey, createPublicKey, sign, verify, type KeyObject } from 'crypto';
import { canonicalJson } from './canonical';
import { SIGNING_KEY_ID } from './demo-public';
import type { Receipt } from './types';

/** Fields covered by ed25519_signature. Order does not matter; canonical JSON sorts keys. */
export const SIGNED_FIELDS = [
  'amount_minor',
  'checks',
  'consensus',
  'currency',
  'document_invoice',
  'expires_at',
  'invoice_hash',
  'jti',
  'key_id',
  'latency_ms',
  'layers',
  'model_pins_hash',
  'payout_destination',
  'policy_hash',
  'policy_id',
  'reasons',
  'rules_version',
  'signed_at',
  'tenant_id',
  'ttl_seconds',
  'verdict',
  'verdict_id',
] as const;

const PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

export type Signer = {
  keyId: string;
  publicKey: KeyObject;
  publicKeyRaw: Buffer;
  sign: (message: Uint8Array) => Buffer;
};

export function signingView(receipt: Receipt): Record<string, unknown> {
  const view: Record<string, unknown> = {};
  for (const field of SIGNED_FIELDS) view[field] = receipt[field];
  return view;
}

export function signingBytes(receipt: Receipt): Buffer {
  return Buffer.from(canonicalJson(signingView(receipt)), 'utf8');
}

export function signerFromSeed(seedText: string, keyId = SIGNING_KEY_ID): Signer {
  const seed = createHash('sha256').update(seedText, 'utf8').digest();
  const privateKey = createPrivateKey({
    key: Buffer.concat([PKCS8_PREFIX, seed]),
    format: 'der',
    type: 'pkcs8',
  });
  const publicKey = createPublicKey(privateKey);
  const spki = publicKey.export({ format: 'der', type: 'spki' });
  const der = Buffer.isBuffer(spki) ? spki : Buffer.from(spki);
  return {
    keyId,
    publicKey,
    publicKeyRaw: der.subarray(der.length - 32),
    sign(message: Uint8Array) {
      return sign(null, message, privateKey);
    },
  };
}

export function attachSignature(receipt: Receipt, signer: Signer): Receipt {
  const signed: Receipt = { ...receipt, key_id: signer.keyId };
  signed.ed25519_signature = signer.sign(signingBytes(signed)).toString('base64');
  return signed;
}

export function verifyReceiptSignature(receipt: Receipt, publicKey: KeyObject, expectedKeyId?: string): boolean {
  if (!receipt.ed25519_signature || !receipt.key_id) return false;
  if (expectedKeyId && receipt.key_id !== expectedKeyId) return false;
  const signature = Buffer.from(receipt.ed25519_signature, 'base64');
  return verify(null, signingBytes(receipt), publicKey, signature);
}

export function verifyReceiptWithSigner(receipt: Receipt, signer: Signer): boolean {
  return verifyReceiptSignature(receipt, signer.publicKey, signer.keyId);
}
