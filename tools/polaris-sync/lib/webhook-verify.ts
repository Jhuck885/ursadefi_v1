import { createHmac, timingSafeEqual } from 'node:crypto';
import { PolarisSyncError } from './errors.ts';

export type VerifyResult = { verified: true; delivery_id: string };

function hmac(secret: string, timestamp: string, deliveryId: string, rawBody: string): string {
  return createHmac('sha256', Buffer.from(secret, 'utf8')).update(`${timestamp}.${deliveryId}.${rawBody}`, 'utf8').digest('hex');
}

function safeEqualHex(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function verifyWebhookSignature(args: {
  rawBody: string;
  headers: { get(name: string): string | null };
  secret: string;
  previousSecret?: string | null;
  nowSec?: number;
}): VerifyResult {
  const deliveryId = args.headers.get('x-polaris-webhook-id') ?? args.headers.get('X-Polaris-Webhook-Id');
  const timestamp = args.headers.get('x-polaris-webhook-timestamp') ?? args.headers.get('X-Polaris-Webhook-Timestamp');
  const signature = args.headers.get('x-polaris-webhook-signature') ?? args.headers.get('X-Polaris-Webhook-Signature');
  if (!deliveryId || !timestamp || !signature) {
    throw new PolarisSyncError('Missing webhook signature headers.', 1);
  }
  const ts = Number(timestamp);
  const now = args.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isInteger(ts) || Math.abs(now - ts) > 300) {
    throw new PolarisSyncError('Webhook timestamp is outside the 300 second window.', 1);
  }
  const presented = signature
    .split(/\s+/)
    .map((part) => part.trim())
    .filter((part) => part.startsWith('v1='))
    .map((part) => part.slice(3));
  const secrets = [args.secret, args.previousSecret].filter((value): value is string => !!value);
  const matched = secrets.some((secret) => presented.some((candidate) => safeEqualHex(candidate, hmac(secret, timestamp, deliveryId, args.rawBody))));
  if (!matched) throw new PolarisSyncError('Webhook signature mismatch.', 1);
  return { verified: true, delivery_id: deliveryId };
}

export async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}
