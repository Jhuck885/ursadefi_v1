import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  decryptWebhookSecret,
  encryptWebhookSecret,
  generateWebhookSecret,
  hmacWebhookPayload,
  loadSyncEncKey,
  secretAad,
  signWebhookHeaders,
  verifyWebhookSignature,
} from './sync-sign';

const KEY = randomBytes(32).toString('base64');

describe('AES-256-GCM webhook secrets', () => {
  it('round-trips, uses unique IVs, and fails on tamper or AAD mismatch', () => {
    const loaded = loadSyncEncKey(KEY);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const aad = secretAad('ten_acme', '11111111-1111-1111-1111-111111111111', 1);
    const first = encryptWebhookSecret('whsec_abc', aad, loaded.key);
    const second = encryptWebhookSecret('whsec_abc', aad, loaded.key);
    expect(first).not.toBe(second);
    expect(decryptWebhookSecret(first, aad, loaded.key)).toBe('whsec_abc');

    const parts = first.split('.');
    const tampered = `${parts[0]}.${parts[1]}.${parts[2]}.${Buffer.from('nope').toString('base64url')}`;
    expect(decryptWebhookSecret(tampered, aad, loaded.key)).toBeNull();
    expect(decryptWebhookSecret(first, secretAad('ten_other', '11111111-1111-1111-1111-111111111111', 1), loaded.key)).toBeNull();
    expect(decryptWebhookSecret(first, secretAad('ten_acme', '22222222-2222-2222-2222-222222222222', 1), loaded.key)).toBeNull();
    expect(decryptWebhookSecret(first, secretAad('ten_acme', '11111111-1111-1111-1111-111111111111', 2), loaded.key)).toBeNull();
  });

  it('rejects missing, non-base64, and wrong-length keys', () => {
    expect(loadSyncEncKey('').ok).toBe(false);
    expect(loadSyncEncKey('not-base64').ok).toBe(false);
    expect(loadSyncEncKey(randomBytes(16).toString('base64')).ok).toBe(false);
    expect(loadSyncEncKey(KEY).ok).toBe(true);
  });
});

describe('HMAC webhook signatures', () => {
  it('verifies a valid signature, rejects tamper/stale/future timestamps, and accepts rotation overlap', () => {
    const secret = generateWebhookSecret();
    const previous = generateWebhookSecret();
    expect(secret.startsWith('whsec_')).toBe(true);
    expect(secret.length).toBe('whsec_'.length + 43);
    const body = '{"ok":true}';
    const deliveryId = '11111111-1111-1111-1111-111111111111';
    const timestamp = '1700000000';
    const headers = signWebhookHeaders({
      secret,
      previousSecret: previous,
      timestamp,
      deliveryId,
      rawBody: body,
      secretVersion: 2,
    });
    expect(
      verifyWebhookSignature({
        secrets: [secret],
        timestamp,
        deliveryId,
        rawBody: body,
        signatureHeader: headers['X-Polaris-Webhook-Signature']!,
        nowSec: 1700000000,
      }),
    ).toBe(true);
    expect(
      verifyWebhookSignature({
        secrets: [previous],
        timestamp,
        deliveryId,
        rawBody: body,
        signatureHeader: headers['X-Polaris-Webhook-Signature']!,
        nowSec: 1700000000,
      }),
    ).toBe(true);
    expect(
      verifyWebhookSignature({
        secrets: [secret],
        timestamp,
        deliveryId,
        rawBody: '{"ok":false}',
        signatureHeader: headers['X-Polaris-Webhook-Signature']!,
        nowSec: 1700000000,
      }),
    ).toBe(false);
    expect(
      verifyWebhookSignature({
        secrets: [secret],
        timestamp,
        deliveryId,
        rawBody: body,
        signatureHeader: headers['X-Polaris-Webhook-Signature']!,
        nowSec: 1700000400,
      }),
    ).toBe(false);
    expect(
      verifyWebhookSignature({
        secrets: [secret],
        timestamp: '1700001000',
        deliveryId,
        rawBody: body,
        signatureHeader: `v1=${hmacWebhookPayload(secret, '1700001000', deliveryId, body)}`,
        nowSec: 1700000000,
      }),
    ).toBe(false);
  });

  it('reuses the delivery id on retry with a fresh timestamp', () => {
    const secret = generateWebhookSecret();
    const deliveryId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const body = '{"id":"evt_1"}';
    const first = signWebhookHeaders({ secret, timestamp: '100', deliveryId, rawBody: body, secretVersion: 1 });
    const retry = signWebhookHeaders({ secret, timestamp: '200', deliveryId, rawBody: body, secretVersion: 1 });
    expect(first['X-Polaris-Webhook-Id']).toBe(retry['X-Polaris-Webhook-Id']);
    expect(first['X-Polaris-Webhook-Timestamp']).not.toBe(retry['X-Polaris-Webhook-Timestamp']);
    expect(first['X-Polaris-Webhook-Signature']).not.toBe(retry['X-Polaris-Webhook-Signature']);
  });
});
