/**
 * Profile save feedback and load merge (pure, browser-safe).
 * The Profile page saves to this device first, then to the account. A failed account save must
 * be visible, and a device copy that hasn't reached the account must not be wiped on load.
 */
/** Old browser-wide keys (before per-wallet keys). Migrated once, or discarded. */
export const LEGACY_PROFILE_KEY = 'ursadefi_company_profile';
export const LEGACY_PENDING_KEY = 'ursadefi_company_profile_pending';
const PROFILE_PREFIX = 'ursadefi_company_profile:';
const PENDING_PREFIX = 'ursadefi_company_profile_pending:';

/** Device copy of one wallet's profile. */
export const profileKey = (wallet: string) => PROFILE_PREFIX + wallet;
/** Set while that wallet's device copy has changes its account doesn't have yet. */
export const pendingKey = (wallet: string) => PENDING_PREFIX + wallet;

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
  key(i: number): string | null;
  readonly length: number;
}

/** Owner stored inside a legacy copy (`wallet` or `walletAddress`), or null if none/unreadable. */
function legacyOwner(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    const o = v && typeof v === 'object' ? (v.wallet ?? v.walletAddress) : null;
    return typeof o === 'string' && o.trim() ? o.trim() : null;
  } catch {
    return null;
  }
}

/**
 * One-time migration of the old browser-wide copy. It moves to `wallet` only if its JSON names
 * an owner (`wallet` or `walletAddress`) equal to `wallet`, and `wallet` has no per-wallet copy yet.
 * Otherwise (no owner stored, or another owner) it is discarded and nothing is set pending: the
 * server copy is the source of truth. In every case the legacy keys are removed.
 */
export function migrateLegacyProfile(s: KV, wallet: string): void {
  const legacy = s.getItem(LEGACY_PROFILE_KEY);
  const legacyPending = s.getItem(LEGACY_PENDING_KEY);
  if (legacy === null && legacyPending === null) return;
  if (legacy !== null && legacyOwner(legacy) === wallet && s.getItem(profileKey(wallet)) === null) {
    s.setItem(profileKey(wallet), legacy);
    if (legacyPending === '1') s.setItem(pendingKey(wallet), '1');
  }
  s.removeItem(LEGACY_PROFILE_KEY);
  s.removeItem(LEGACY_PENDING_KEY);
}

/** The current wallet's device copy (after migration), or null. Never another wallet's. */
export function readDeviceProfile(s: KV, wallet: string | null | undefined): { raw: string | null; pending: boolean } {
  if (!wallet) return { raw: null, pending: false };
  migrateLegacyProfile(s, wallet);
  return { raw: s.getItem(profileKey(wallet)), pending: s.getItem(pendingKey(wallet)) === '1' };
}

/** Parsed device profile for display (banner, PDF, reports). {} when none or unreadable. */
export function readDeviceProfileJson<T = Record<string, any>>(s: KV, wallet: string | null | undefined): Partial<T> {
  const { raw } = readDeviceProfile(s, wallet);
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export type SaveOutcome =
  | { kind: 'saved' }
  | { kind: 'local'; message: string };

/** Map an account-save result to what the user sees. */
export function saveOutcome(r: { error: string | null; status?: number }): SaveOutcome {
  if (!r.error) return { kind: 'saved' };
  if (r.status === 401) return { kind: 'local', message: "You're signed out. Sign in again, then save." };
  if (r.status === 403 || r.status === 422) return { kind: 'local', message: r.error };
  return { kind: 'local', message: `Couldn't save to your account (${r.error}).` };
}

/**
 * Pick the profile to show on load. A pending device copy wins over the account copy, so an
 * unsaved logo or details are kept until they reach the account. Otherwise the account copy
 * (when it has a company name or username) replaces the device copy, as before.
 */
export function chooseProfileOnLoad<T>(
  local: T | null,
  cloud: T | null,
  cloudHasIdentity: boolean,
  pending: boolean,
): { profile: T | null; source: 'local' | 'cloud' | 'none' } {
  if (pending && local) return { profile: local, source: 'local' };
  if (cloud && cloudHasIdentity) return { profile: cloud, source: 'cloud' };
  if (local) return { profile: local, source: 'local' };
  return { profile: null, source: 'none' };
}
