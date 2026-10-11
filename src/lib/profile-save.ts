/**
 * Profile save feedback and load merge (pure, browser-safe).
 * The Profile page saves to this device first, then to the account. A failed account save must
 * be visible, and a device copy that hasn't reached the account must not be wiped on load.
 */
export const PROFILE_KEY = 'ursadefi_company_profile';
/** Set while the device copy has changes the account doesn't have yet. */
export const PROFILE_PENDING_KEY = 'ursadefi_company_profile_pending';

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
