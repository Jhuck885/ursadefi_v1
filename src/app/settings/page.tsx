'use client';

import { useWallet } from '@/context/WalletContext';
import Link from 'next/link';
import LeftSidebar from '@/components/layout/LeftSidebar';
import { Settings, Wallet, LogOut, Shield, KeyRound, Bitcoin } from 'lucide-react';
import { useState, useEffect } from 'react';
import { isDemoWallet } from '@/lib/demo';

export default function SettingsPage() {
  const { wallet, disconnect, isConnected } = useWallet();
  const [allMsg, setAllMsg] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [btcXpub, setBtcXpub] = useState('');
  const [btcSaving, setBtcSaving] = useState(false);
  const [btcMsg, setBtcMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/session', { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { isAdmin: false }))
      .catch(() => ({ isAdmin: false }))
      .then((j: { isAdmin?: boolean }) => {
        if (!cancelled) setIsAdmin(!!j.isAdmin);
      });
    if (isConnected && !isDemoWallet(wallet?.address)) {
      fetch('/api/data/profile', { credentials: 'same-origin', cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : { data: null }))
        .catch(() => ({ data: null }))
        .then((j: { data?: { btc_xpub?: string | null } | null }) => {
          if (!cancelled && j?.data?.btc_xpub) setBtcXpub(j.data.btc_xpub);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [wallet?.address, isConnected]);

  const saveBtcXpub = async (e: React.FormEvent) => {
    e.preventDefault();
    setBtcSaving(true);
    setBtcMsg(null);
    try {
      const res = await fetch('/api/data/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ btc_xpub: btcXpub.trim() || null }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) setBtcMsg(d?.error || 'Could not save Bitcoin XPUB');
      else setBtcMsg(btcXpub.trim() ? 'Watch-only Bitcoin XPUB saved.' : 'Bitcoin XPUB cleared.');
    } catch {
      setBtcMsg('Could not save Bitcoin XPUB');
    } finally {
      setBtcSaving(false);
    }
  };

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
    <div className="flex min-h-screen text-[var(--text-primary)]">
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
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 btn-primary rounded-full text-sm font-medium transition"
              >
                <Wallet className="w-4 h-4" />
                {isConnected ? 'Switch Wallet' : 'Connect Wallet'}
              </Link>

              {isConnected && (
                <button
                  onClick={disconnect}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 border border-[var(--danger-border)] text-[var(--danger)] hover:bg-[var(--danger-bg)] rounded-full text-sm transition"
                >
                  <LogOut className="w-4 h-4" />
                  Disconnect
                </button>
              )}

              {isConnected && !isDemoWallet(wallet?.address) && (
                <button
                  onClick={logoutEverywhere}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 border border-[var(--danger-border)] text-[var(--danger)] hover:bg-[var(--danger-bg)] rounded-full text-sm transition"
                >
                  <LogOut className="w-4 h-4" />
                  Log out everywhere
                </button>
              )}
            </div>
          </div>


          {isConnected && !isDemoWallet(wallet?.address) && (
            <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-2xl p-6 mt-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold flex items-center gap-2">
                    <KeyRound className="w-5 h-5 text-[var(--brand-primary)]" />
                    SaaS Checkout Keys
                  </h2>
                  <p className="text-sm text-[var(--text-secondary)] mt-1">
                    Issue Bearer API keys and signed webhooks to connect your SaaS apps.
                  </p>
                </div>
                <Link
                  href="/settings/apps"
                  className="shrink-0 inline-flex items-center px-4 py-2 rounded-full text-sm font-medium border border-[var(--border-color)] hover:bg-[var(--bg-primary)] transition"
                >
                  Open
                </Link>
              </div>
            </div>
          )}

          {isConnected && !isDemoWallet(wallet?.address) && (
            <form
              onSubmit={saveBtcXpub}
              className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-2xl p-6 mt-6 space-y-3"
            >
              <div>
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <Bitcoin className="w-5 h-5 text-amber-500" />
                  Bitcoin (BTC) Watch-Only XPUB
                </h2>
                <p className="text-sm text-[var(--text-secondary)] mt-1">
                  Accept native BTC with 0% processor or conversion fees. Derives a unique <code className="text-xs">bc1q...</code> address per invoice—never enter private keys.
                </p>
              </div>
              <input
                value={btcXpub}
                onChange={(e) => setBtcXpub(e.target.value)}
                placeholder="zpub... or xpub..."
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs font-mono"
              />
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={btcSaving}
                  className="px-4 py-2 rounded-full btn-primary text-sm font-medium disabled:opacity-50"
                >
                  {btcSaving ? 'Saving…' : 'Save BTC XPUB'}
                </button>
                {btcMsg && <span className="text-xs text-[var(--text-secondary)]">{btcMsg}</span>}
              </div>
            </form>
          )}

          {isAdmin && (
            <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-2xl p-6 mt-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold flex items-center gap-2">
                    <Shield className="w-5 h-5 text-[var(--brand-primary)]" />
                    Pilot
                  </h2>
                  <p className="text-sm text-[var(--text-secondary)] mt-1">
                    Owner only. Agent pay (pilot) and seller-wallet allowlist (off by default).
                  </p>
                </div>
                <Link
                  href="/settings/pilot"
                  className="shrink-0 inline-flex items-center px-4 py-2 rounded-full text-sm font-medium border border-[var(--border-color)] hover:bg-[var(--bg-primary)] transition"
                >
                  Open
                </Link>
              </div>
            </div>
          )}

          {allMsg && <p className="text-xs text-[var(--text-secondary)] text-center mt-4">{allMsg}</p>}

          <p className="text-xs text-[var(--text-muted)] text-center mt-8">
            Client payments go wallet to wallet on the XRP Ledger. You sign in Xaman. Ursa Invoice doesn&apos;t receive your keys.
          </p>
        </div>
      </div>
    </div>
  );
}
