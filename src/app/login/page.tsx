'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useWallet } from '@/context/WalletContext';
import XRPLConnect from '@/components/XRPLConnect';
import BrandMark from '@/components/layout/BrandMark';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  const router = useRouter();
  const { wallet, isReady, setWallet } = useWallet();

  useEffect(() => {
    if (isReady && wallet) {
      router.replace('/dashboard');
    }
  }, [isReady, wallet, router]);

  if (!isReady) {
    return (
      <div className="relative flex min-h-[60vh] items-center justify-center text-[var(--text-2)]">
        <div className="relative text-center">
          <div className="text-sm">Loading...</div>
        </div>
      </div>
    );
  }

  if (wallet) {
    return null;
  }

  const handleConnect = (connectedWallet: { address: string; publicKey: string }) => {
    setWallet(connectedWallet);
  };

  return (
    <div className="relative grid min-h-[calc(100dvh-60px-69px)] place-items-center overflow-hidden px-4 py-12 text-[var(--text)]">
      <div className="bg-grid" aria-hidden="true" />
      <div className="relative w-full max-w-[400px]">
        <div className="mb-8 flex justify-center">
          <div className="flex items-center gap-3">
            <BrandMark className="h-11 w-11" />
            <div className="text-left">
              <h1 className="ui-wordmark text-[26px] font-bold leading-7 tracking-[-0.02em]">UrsaDeFi</h1>
              <p className="mt-0.5 text-[13px] font-medium leading-[18px] text-[var(--accent)]">XRPL Invoicing</p>
            </div>
          </div>
        </div>

        <div className="rounded-[var(--r-lg)] border border-[var(--border)] bg-[var(--bg)] p-8 shadow-[var(--shadow-overlay)]">
          <div className="mb-6 text-center">
            <h2 className="ui-h2 mb-1">Welcome</h2>
            <p className="text-[var(--text-2)]">Sign in with your XRPL wallet</p>
          </div>

          <div className="cta-stack">
            <XRPLConnect onConnect={handleConnect} />
          </div>
        </div>

        <div className="mt-4 text-center text-[13px] leading-5 text-[var(--text-3)]">
          Secure • No passwords • Self-custodial
        </div>
      </div>
    </div>
  );
}
