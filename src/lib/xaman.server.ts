import 'server-only';
import { XummSdk } from 'xumm-sdk';
import { serverEnv } from './env.server';

let sdk: XummSdk | null = null;

/** Lazily-built Xaman SDK client (server-only; secret never reaches the browser). */
export function getXumm(): XummSdk {
  if (!sdk) sdk = new XummSdk(serverEnv.xummApiKey(), serverEnv.xummApiSecret());
  return sdk;
}

const CLASSIC = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

export type SignInCheck =
  | { state: 'signed'; wallet: string }
  | { state: 'pending' }
  | { state: 'expired' }
  | { state: 'rejected'; reason: string };

/** Pure: decide whether a fetched Xaman payload is a valid, completed SignIn for this nonce. */
export function checkSignInPayload(p: any, expectedUuid: string, expectedId: string): SignInCheck {
  if (!p || !p.meta) return { state: 'rejected', reason: 'payload not found' };
  if (p.meta.uuid !== expectedUuid) return { state: 'rejected', reason: 'uuid mismatch' };
  if (p.payload?.tx_type !== 'SignIn') return { state: 'rejected', reason: 'not a SignIn payload' };
  if (p.custom_meta?.identifier !== expectedId) return { state: 'rejected', reason: 'identifier mismatch' };
  if (p.meta.cancelled) return { state: 'rejected', reason: 'cancelled' };
  if (!p.meta.resolved || !p.meta.signed) {
    return p.meta.expired ? { state: 'expired' } : p.meta.resolved ? { state: 'rejected', reason: 'declined' } : { state: 'pending' };
  }
  const wallet = p.response?.account;
  if (typeof wallet !== 'string' || !CLASSIC.test(wallet)) return { state: 'rejected', reason: 'no resolved account' };
  return { state: 'signed', wallet };
}
