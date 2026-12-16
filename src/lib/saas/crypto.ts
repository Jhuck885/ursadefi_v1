import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export type SaasMode = 'live' | 'test';

const API_KEY_RX = /^ursa_(live|test)_[0-9a-f]{48}$/;

/** Generate a new API key and its SHA-256 hash (only the hash is persisted). */
export function generateApiKey(mode: SaasMode = 'live'): { key: string; prefix: string; hash: string } {
  const secret = randomBytes(24).toString('hex');
  const key = `ursa_${mode}_${secret}`;
  return {
    key,
    prefix: key.slice(0, 16),
    hash: hashApiKey(key),
  };
}

/** Validate API key format before hashing/querying. */
export function isValidApiKeyFormat(raw: string): boolean {
  return API_KEY_RX.test(raw);
}

/** Deterministic SHA-256 hex digest of an API key. */
export function hashApiKey(rawKey: string): string {
  return createHash('sha256').update(rawKey).digest('hex');
}

/** Generate an HMAC webhook signing secret (`whsec_...`). */
export function generateWebhookSecret(): string {
  return `whsec_${randomBytes(32).toString('hex')}`;
}

/**
 * Create an Ursa-Signature header (`t=<unix>,v1=<hmac_sha256_hex>`).
 * Matches Stripe's signing scheme so SaaS consumers verify `t + "." + rawBody`.
 */
export function signUrsaWebhookPayload(
  rawBody: string,
  secret: string,
  timestampSec: number = Math.floor(Date.now() / 1000),
): string {
  const sig = createHmac('sha256', secret).update(`${timestampSec}.${rawBody}`).digest('hex');
  return `t=${timestampSec},v1=${sig}`;
}

function safeHexEqual(aHex: string, bHex: string): boolean {
  if (!/^[0-9a-f]+$/i.test(aHex) || !/^[0-9a-f]+$/i.test(bHex)) return false;
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

function verifyTimestampedHmac(
  rawBody: string,
  header: string | null | undefined,
  secret: string,
  toleranceSec: number,
  nowSec: number,
): boolean {
  if (!header || !secret) return false;
  let timestamp: number | null = null;
  const v1s: string[] = [];
  for (const part of header.split(',')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === 't') {
      const n = Number(v);
      if (Number.isSafeInteger(n) && n > 0) timestamp = n;
    } else if (k === 'v1' && v) {
      v1s.push(v);
    }
  }
  if (timestamp === null || v1s.length === 0) return false;
  if (Math.abs(nowSec - timestamp) > toleranceSec) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  return v1s.some((sig) => safeHexEqual(sig, expected));
}

/** Verify an incoming `Ursa-Signature` header (useful both in tests and SaaS backends). */
export function verifyUrsaWebhookSignature(
  rawBody: string,
  header: string | null | undefined,
  secret: string,
  toleranceSec = 300,
  nowSec: number = Math.floor(Date.now() / 1000),
): boolean {
  return verifyTimestampedHmac(rawBody, header, secret, toleranceSec, nowSec);
}

/** Verify a `Stripe-Signature` header (`t=...,v1=...`) in constant time. */
export function verifyStripeSignature(
  rawBody: string,
  header: string | null | undefined,
  secret: string,
  toleranceSec = 300,
  nowSec: number = Math.floor(Date.now() / 1000),
): boolean {
  return verifyTimestampedHmac(rawBody, header, secret, toleranceSec, nowSec);
}
