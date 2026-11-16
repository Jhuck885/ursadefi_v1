'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useWallet } from '@/context/WalletContext';
import XRPLConnect from '@/components/XRPLConnect';
import { api } from '@/lib/data-client';
import { isDemoWallet } from '@/lib/demo';
import { hasAccount } from '@/lib/signup';
import HeaderLockup from '@/components/layout/HeaderLockup';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  const router = useRouter();
  const { wallet, isReady } = useWallet();

  // Signed in: a wallet with a business profile goes to the dashboard; one without goes to
  // sign-up step 1 (never an empty dashboard). If the profile can't be read, open the dashboard.
  useEffect(() => {
    if (!isReady || !wallet?.address) return;
    let cancelled = false;
    (async () => {
      let dest = '/dashboard';
      if (!isDemoWallet(wallet.address)) {
        const r = await api.getProfile();
        if (!r.error && !hasAccount(r.data)) dest = '/signup';
      }
      if (!cancelled) router.replace(dest);
    })();
    return () => {
      cancelled = true;
    };
  }, [isReady, wallet?.address, router]);

  if (!isReady) {
    return (
      <div className="relative min-h-screen flex items-center justify-center text-[var(--text-primary)]">
        <div className="relative z-10 text-center">
          <div className="text-2xl font-bold mb-4">Loading...</div>
        </div>
      </div>
    );
  }

  if (wallet) {
    return (
      <div className="relative min-h-[50vh] flex items-center justify-center text-sm text-[var(--text-secondary)]">
        Opening your workspace...
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center px-4 text-[var(--text-primary)]">
      <div className="relative z-10 max-w-md w-full">
        <div className="flex justify-center mb-10">
          <div className="flex flex-col items-center gap-3">
            <HeaderLockup size={48} />
            <p className="text-[var(--brand-primary)] text-sm">XRPL invoicing: bill in USD, settle in RLUSD.</p>
          </div>
        </div>

        <div className="bg-[var(--bg-secondary)]/90 backdrop-blur-md border border-[var(--border-color)] rounded-2xl p-8 border border-[var(--border-color)]">
          <div className="text-center mb-8">
            <h2 className="text-2xl font-semibold mb-1">Welcome back</h2>
            <p className="text-[var(--text-secondary)]">Login with your Xaman wallet</p>
          </div>

          {/* Routing happens in the effect above once the session wallet is set. */}
          <XRPLConnect redirectTo={null} />
        </div>

        <p className="text-center mt-6 text-sm text-[var(--text-secondary)]">
          New to Ursa?{' '}
          <Link href="/signup" className="text-[var(--brand-ink)] font-medium underline underline-offset-2">
            Create an account
          </Link>
        </p>
        <div className="text-center mt-3 text-xs text-[var(--text-secondary)]">
          Wallet to wallet. Your keys stay in Xaman.
        </div>
      </div>
    </div>
  );
}
