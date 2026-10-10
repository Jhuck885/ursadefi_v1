'use client';

import { useWallet } from '@/context/WalletContext';
import Link from 'next/link';
import LeftSidebar from '@/components/layout/LeftSidebar';
import { Settings, Wallet, LogOut } from 'lucide-react';
import { useState } from 'react';
import { isDemoWallet } from '@/lib/demo';

export default function SettingsPage() {
  const { wallet, disconnect, isConnected } = useWallet();
  const [allMsg, setAllMsg] = useState<string | null>(null);

  /** R2: revoke every session for this wallet on all devices, then disconnect here. */
  const logoutEverywhere = async () => {
    if (!confirm('Log out on every device and browser?')) return;
    try {
      const res = await fetch('/api/auth/logout-all', { method: 'POST', credentials: 'same-origin' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAllMsg(j.error || 'Could not log out everywhere');
        return;
      }
      setAllMsg(`Logged out of ${j.revoked ?? 0} session(s).`);
      disconnect();
    } catch {
      setAllMsg('Could not log out everywhere');
    }
  };

  return (
    <div className="flex min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <div className="w-72 border-r border-[var(--border-color)] hidden lg:block flex-shrink-0">
        <LeftSidebar />
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-xl mx-auto px-6 py-10">
          <div className="flex items-center gap-3 mb-8">
            <Settings className="w-7 h-7 text-[var(--brand-primary)]" />
            <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
          </div>

          <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-2xl p-6 space-y-6">
            <div>
              <p className="text-sm text-[var(--text-secondary)] mb-1">Connected Wallet</p>
              {isConnected && wallet?.address ? (
                <p className="font-mono text-sm break-all">{wallet.address}</p>
              ) : (
                <p className="text-sm text-[var(--text-muted)]">No wallet connected</p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <Link
                href="/"
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white rounded-full text-sm font-medium transition"
              >
                <Wallet className="w-4 h-4" />
                {isConnected ? 'Switch Wallet' : 'Connect Wallet'}
              </Link>

              {isConnected && (
                <button
                  onClick={disconnect}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 border border-red-900/50 text-red-400 hover:bg-red-950/30 rounded-full text-sm transition"
                >
                  <LogOut className="w-4 h-4" />
                  Disconnect
                </button>
              )}

              {isConnected && !isDemoWallet(wallet?.address) && (
                <button
                  onClick={logoutEverywhere}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 border border-red-900/50 text-red-400 hover:bg-red-950/30 rounded-full text-sm transition"
                >
                  <LogOut className="w-4 h-4" />
                  Log out everywhere
                </button>
              )}
            </div>
          </div>

          {allMsg && <p className="text-xs text-[var(--text-secondary)] text-center mt-4">{allMsg}</p>}

          <p className="text-xs text-[var(--text-muted)] text-center mt-8">
            UrsaDeFi is non-custodial. Your keys stay in Xaman.
          </p>
        </div>
      </div>
    </div>
  );
}
