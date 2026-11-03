/**
 * Demo sandbox helpers — local-only isolation for tests and legacy cleanup.
 *
 * Public "Try Demo" entry points were removed. These helpers still:
 *  1. Detect demo wallet ids (`demo_*` or the legacy shared address)
 *  2. Wipe local app data that belonged to a demo session
 *  3. Keep server/DAL guards from treating a demo id as a real wallet
 *
 * Do not reintroduce a UI path that calls startFreshDemoSandbox without product approval.
 */

/** Legacy fixed address (old demos). Still treated as demo-only. */
export const LEGACY_DEMO_WALLET_ADDRESS = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';

export const DEMO_WALLET_PUBLIC_KEY =
  'ED00000000000000000000000000000000000000000000000000000000000000';

const DEMO_PREFIX = 'demo_';

export function isDemoWallet(address?: string | null): boolean {
  if (!address) return false;
  const a = address.trim();
  return a === LEGACY_DEMO_WALLET_ADDRESS || a.startsWith(DEMO_PREFIX);
}

/** Cryptographically-ish unique id for this sandbox instance. */
function newSandboxId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
}

/**
 * Create a one-off demo wallet. Call only after resetDemoLocalState().
 * Address is unique every time — never reuses another visitor's id.
 */
export function createFreshDemoWallet(): { address: string; publicKey: string } {
  const id = newSandboxId();
  return {
    address: `${DEMO_PREFIX}${id}`,
    publicKey: DEMO_WALLET_PUBLIC_KEY,
  };
}

const LOCAL_KEYS = [
  'ursadefi_company_profile',
  'ursadefi_company_profile_pending',
  'invoices',
  'clients',
  'ursadefi_invoice_reminders',
  'xrpl_wallet',
  'company_profile',
  'profile',
  'ursadefi_profile',
  'ursadefi_demo_session',
] as const;

/** Wallet the key belongs to, for per-wallet profile keys (ursadefi_company_profile[_pending]:<wallet>). */
function perWalletOwner(k: string): string | null {
  const m = /^ursadefi_company_profile(?:_pending)?:(.+)$/.exec(k);
  return m ? m[1] : null;
}

type DemoStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/**
 * Remove every local key that could hold identity or invoices, including the per-wallet profile
 * and pending keys of demo wallets. A real (non-demo) wallet's per-wallet profile is kept, so
 * trying the demo never wipes a real profile that is still waiting to save.
 */
export function clearDemoKeys(s: DemoStore): void {
  for (const key of LOCAL_KEYS) s.removeItem(key);
  const toRemove: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (!k) continue;
    const owner = perWalletOwner(k);
    if (owner !== null) {
      if (isDemoWallet(owner)) toRemove.push(k);
      continue;
    }
    if (k.startsWith('ursadefi_') || k.startsWith('demo_')) toRemove.push(k);
  }
  toRemove.forEach((k) => s.removeItem(k));
}

/**
 * Hard sandbox reset — empties every local key that could hold identity or invoices.
 * Used when discarding a leftover demo session on hydrate or disconnect.
 */
export function resetDemoLocalState(): void {
  if (typeof window === 'undefined') return;
  try {
    clearDemoKeys(localStorage);
    try {
      sessionStorage.removeItem('ursadefi_demo_session');
    } catch {}
  } catch {
    // private mode / quota — ignore
  }
}


/**
 * If `xrpl_wallet` holds any demo address (legacy or `demo_*`), wipe demo local
 * state and return true. Callers must stay signed out — never restore demo UI.
 */
export function wipeStoredDemoWallet(storage: DemoStore): boolean {
  const saved = storage.getItem('xrpl_wallet');
  if (!saved) return false;
  let parsed: { address?: string } | null = null;
  try {
    parsed = JSON.parse(saved);
  } catch {
    storage.removeItem('xrpl_wallet');
    return false;
  }
  if (parsed?.address && isDemoWallet(parsed.address)) {
    clearDemoKeys(storage);
    return true;
  }
  return false;
}

/** Wipe + unique demo wallet. No UI caller; retained for tests / later cleanup. */
export function startFreshDemoSandbox(): { address: string; publicKey: string } {
  resetDemoLocalState();
  const wallet = createFreshDemoWallet();
  try {
    sessionStorage.setItem('ursadefi_demo_session', wallet.address);
  } catch {}
  return wallet;
}
