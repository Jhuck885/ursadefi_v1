'use client';

import InvoiceFeed from '@/components/invoice/InvoiceFeed';
import CreateInvoiceButton from '@/components/layout/CreateInvoiceButton';
import { useWallet } from '@/context/WalletContext';
import ProfileBanner from '@/components/dashboard/ProfileBanner';
import { AlertCircle } from 'lucide-react';

export default function DashboardPage() {
  const { wallet, isReady } = useWallet();

  if (!isReady) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-[var(--text-2)]">
        Loading wallet...
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 pt-2 pb-20">
      {!wallet && (
        <div
          role="status"
          className="mb-6 flex items-start gap-2.5 rounded-[var(--r-md)] border border-[var(--warning-border)] bg-[var(--warning-soft)] px-4 py-3 text-sm font-medium leading-5 text-[var(--warning)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
          Connect your Xaman wallet from the homepage for full features (demo mode still works below).
        </div>
      )}

      <ProfileBanner />

      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="ui-h2">Activity</h1>
        {/* Visible on tablet / when right sidebar is hidden */}
        <div className="lg:hidden">
          <CreateInvoiceButton variant="inline" />
        </div>
      </div>

      <InvoiceFeed />
    </div>
  );
}
