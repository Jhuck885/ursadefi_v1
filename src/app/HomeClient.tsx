'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import XRPLConnect from '@/components/XRPLConnect';
import { useWallet } from '@/context/WalletContext';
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
      <div className="relative flex min-h-[60vh] items-center justify-center text-[var(--text-2)]">
        <div className="relative text-sm">{wallet?.address ? 'Opening your workspace...' : 'Loading...'}</div>
      </div>
    );
  }

  return (
    <section className="relative overflow-hidden border-b border-[var(--border)] px-4 pb-16 pt-[72px] text-center text-[var(--text)] min-[601px]:px-6 min-[601px]:pb-24 min-[601px]:pt-[120px]">
      <div className="bg-grid" aria-hidden="true" />
      <div className="relative mx-auto max-w-md">
        <div className="mb-5 flex justify-center">
          {/* Theme-aware mask in --text, transparent background. */}
          <BrandMark className="h-[72px] w-[72px]" />
        </div>

        <h1 className="ui-wordmark mb-4 text-[32px] font-bold leading-9 tracking-[-0.022em] text-[var(--text)] min-[601px]:text-[40px] min-[601px]:leading-[44px]">
          URSADEFI
        </h1>

        <p className="mb-8">
          <span className="block text-[20px] font-medium leading-7 text-[var(--text)]">Invoicing on the XRP Ledger.</span>
          <span className="mt-1 block text-[17px] leading-7 text-[var(--text-2)]">Free drafts. 1% when paid. No monthly fee.</span>
          <span className="mt-2 block text-[13px] leading-5 text-[var(--text-3)]">
            RLUSD by default · USDC and XRP also supported · Sign in with Xaman
          </span>
        </p>

        <div className="cta-stack mx-auto w-full min-[601px]:w-[320px]">
          <XRPLConnect />
        </div>

        <div className="mt-8 flex items-center justify-center gap-3 text-sm font-medium">
          <Link href="/help" className="rounded-[var(--r-sm)] text-[var(--text-2)] transition-colors hover:text-[var(--text)]">
            About
          </Link>
          <span className="text-[var(--border-strong)]" aria-hidden="true">/</span>
          <Link href="/faq" className="rounded-[var(--r-sm)] text-[var(--text-2)] transition-colors hover:text-[var(--text)]">
            FAQ
          </Link>
        </div>
      </div>
    </section>
  );
}
