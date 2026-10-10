'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import XRPLConnect from '@/components/XRPLConnect';
import { useWallet } from '@/context/WalletContext';
import HeroBackdrop from '@/components/layout/HeroBackdrop';
import BrandMark from '@/components/layout/BrandMark';

export default function Landing() {
  const router = useRouter();
  const { wallet, isReady } = useWallet();

  useEffect(() => {
    if (isReady && wallet?.address) {
      router.replace('/dashboard');
    }
  }, [isReady, wallet, router]);

  if (!isReady || wallet?.address) {
    return (
      <div className="relative min-h-screen flex items-center justify-center text-[var(--text-secondary)]">
        <HeroBackdrop intensity="hero" />
        <div className="relative z-10 text-sm">{wallet?.address ? 'Opening your workspace...' : 'Loading...'}</div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center text-[var(--text-primary)]">
      <HeroBackdrop intensity="hero" />
      <div className="relative z-10 text-center max-w-md px-4">
        <div className="flex justify-center mb-6">
          {/* Theme-aware mask: black in light mode, white in dark mode, transparent background. */}
          <BrandMark className="w-20 h-20" />
        </div>

        <h1 className="text-5xl sm:text-6xl font-bold tracking-tighter mb-4 text-[var(--text-primary)]">URSADEFI</h1>

        <p className="text-[var(--text-secondary)] text-base sm:text-lg mb-8 leading-relaxed">
          Invoicing on the XRP Ledger.
          <br />
          Free drafts. 1% when paid. No monthly fee.
          <br />
          <span className="text-sm text-[var(--text-muted)]">
            RLUSD by default · USDC and XRP also supported · Sign in with Xaman
          </span>
        </p>

        <XRPLConnect />

        <div className="mt-10 flex items-center justify-center gap-4 text-sm">
          <Link
            href="/help"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
          >
            About
          </Link>
          <span className="text-[var(--text-muted)]">/</span>
          <Link
            href="/faq"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
          >
            FAQ
          </Link>
        </div>
      </div>
    </div>
  );
}
