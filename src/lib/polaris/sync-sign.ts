import 'server-only';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const ENC_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
const SECRET_PREFIX = 'whsec_';

export type SyncEncKeyResult = { ok: true; key: Buffer } | { ok: false };

export function loadSyncEncKey(raw = process.env.POLARIS_SYNC_SECRET_ENC_KEY): SyncEncKeyResult {
  const value = (raw ?? '').trim();
  if (!ENC_KEY_RE.test(value)) return { ok: false };
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32) return { ok: false };
  return { ok: true, key };
}

export function isSyncEncConfigured(): boolean {
  return loadSyncEncKey().ok;
}

export function generateWebhookSecret(): string {
  return SECRET_PREFIX + randomBytes(32).toString('base64url');
}

export function secretAad(tenantId: string, webhookId: string, secretVersion: number): Buffer {
  return Buffer.from(`${tenantId}|${webhookId}|${secretVersion}`, 'utf8');
}

export function encryptWebhookSecret(plaintext: string, aad: Buffer, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

export function decryptWebhookSecret(stored: string, aad: Buffer, key: Buffer): string | null {
  const parts = stored.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  try {
    const iv = Buffer.from(parts[1] ?? '', 'base64url');
    const tag = Buffer.from(parts[2] ?? '', 'base64url');
    const ciphertext = Buffer.from(parts[3] ?? '', 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) return null;
    const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function hmacWebhookPayload(secret: string, timestamp: string, deliveryId: string, rawBody: string): string {
  return createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(`${timestamp}.${deliveryId}.${rawBody}`, 'utf8')
    .digest('hex');
}

export function signWebhookHeaders(args: {
  secret: string;
  previousSecret?: string | null;
  timestamp: string;
  deliveryId: string;
  rawBody: string;
  secretVersion: number;
}): Record<string, string> {
  const current = hmacWebhookPayload(args.secret, args.timestamp, args.deliveryId, args.rawBody);
  const signatures = [`v1=${current}`];
  if (args.previousSecret) {
    signatures.push(`v1=${hmacWebhookPayload(args.previousSecret, args.timestamp, args.deliveryId, args.rawBody)}`);
  }
  return {
    'X-Polaris-Webhook-Id': args.deliveryId,
    'X-Polaris-Webhook-Timestamp': args.timestamp,
    'X-Polaris-Webhook-Signature': signatures.join(' '),
    'X-Polaris-Webhook-Key-Id': String(args.secretVersion),
  };
}

export function verifyWebhookSignature(args: {
  secrets: string[];
  timestamp: string;
  deliveryId: string;
  rawBody: string;
  signatureHeader: string;
  nowSec?: number;
  maxSkewSec?: number;
}): boolean {
  const now = args.nowSec ?? Math.floor(Date.now() / 1000);
  const skew = args.maxSkewSec ?? 300;
  const ts = Number(args.timestamp);
  if (!Number.isInteger(ts) || Math.abs(now - ts) > skew) return false;
  const presented = args.signatureHeader
    .split(/\s+/)
    .map((part) => part.trim())
    .filter((part) => part.startsWith('v1='))
    .map((part) => part.slice(3));
  if (presented.length === 0) return false;
  for (const secret of args.secrets) {
    const expected = hmacWebhookPayload(secret, args.timestamp, args.deliveryId, args.rawBody);
    const expectedBuf = Buffer.from(expected, 'utf8');
    for (const candidate of presented) {
      const got = Buffer.from(candidate, 'utf8');
      if (got.length === expectedBuf.length && timingSafeEqual(got, expectedBuf)) return true;
    }
  }
  return false;
}
