import { describe, it, expect } from 'vitest';
import {
  clearDemoKeys,
  isDemoWallet,
  LEGACY_DEMO_WALLET_ADDRESS,
  wipeStoredDemoWallet,
} from '../demo';

function store(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    get length() {
      return m.size;
    },
  };
}

/** Pre-fix hydrate: wiped legacy only; restored any other isDemoWallet address. */
function oldHydrateRestoredDemo(storage: ReturnType<typeof store>): { address: string } | null {
  const saved = storage.getItem('xrpl_wallet');
  if (!saved) return null;
  let parsed: { address?: string } | null = null;
  try {
    parsed = JSON.parse(saved);
  } catch {
    storage.removeItem('xrpl_wallet');
    return null;
  }
  if (parsed?.address && isDemoWallet(parsed.address)) {
    if (parsed.address === LEGACY_DEMO_WALLET_ADDRESS) {
      clearDemoKeys(storage);
      return null;
    }
    return parsed as { address: string };
  }
  return parsed?.address ? (parsed as { address: string }) : null;
}

describe('wipeStoredDemoWallet (hydrate)', () => {
  it('wipes a non-legacy demo_* xrpl_wallet and leaves no demo state to restore', () => {
    const demoAddr = 'demo_deadbeefcafef00d';
    const s = store({
      xrpl_wallet: JSON.stringify({ address: demoAddr, publicKey: 'ED00' }),
      invoices: '[{"id":"local-demo"}]',
      clients: '[]',
      ursadefi_demo_session: demoAddr,
      [`ursadefi_company_profile:${demoAddr}`]: '{"companyName":"Demo Co"}',
    });

    // Prove the old hydrate path would have restored this wallet (regression lock).
    const oldCopy = store({
      xrpl_wallet: JSON.stringify({ address: demoAddr, publicKey: 'ED00' }),
      invoices: '[{"id":"local-demo"}]',
    });
    expect(oldHydrateRestoredDemo(oldCopy)?.address).toBe(demoAddr);
    expect(oldCopy.getItem('xrpl_wallet')).not.toBeNull();

    expect(wipeStoredDemoWallet(s)).toBe(true);
    expect(s.getItem('xrpl_wallet')).toBeNull();
    expect(s.getItem('invoices')).toBeNull();
    expect(s.getItem('clients')).toBeNull();
    expect(s.getItem('ursadefi_demo_session')).toBeNull();
    expect(s.getItem(`ursadefi_company_profile:${demoAddr}`)).toBeNull();
    expect(isDemoWallet(s.getItem('xrpl_wallet'))).toBe(false);

    // Second hydrate: nothing left to restore.
    expect(wipeStoredDemoWallet(s)).toBe(false);
    expect(s.getItem('xrpl_wallet')).toBeNull();
  });

  it('wipes the legacy shared demo address the same way', () => {
    const s = store({
      xrpl_wallet: JSON.stringify({ address: LEGACY_DEMO_WALLET_ADDRESS, publicKey: 'ED00' }),
      invoices: '[]',
    });
    expect(wipeStoredDemoWallet(s)).toBe(true);
    expect(s.getItem('xrpl_wallet')).toBeNull();
  });

  it('leaves a real wallet blob alone for the session path to revalidate', () => {
    const real = { address: 'rN7n7otQDd6FczFgLdlqtyMVrn3qEXAMPLE', publicKey: 'ED01' };
    const s = store({ xrpl_wallet: JSON.stringify(real), invoices: 'keep-me' });
    expect(wipeStoredDemoWallet(s)).toBe(false);
    expect(JSON.parse(s.getItem('xrpl_wallet')!).address).toBe(real.address);
    expect(s.getItem('invoices')).toBe('keep-me');
  });
});
