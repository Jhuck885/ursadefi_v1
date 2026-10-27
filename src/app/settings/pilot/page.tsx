'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useWallet } from '@/context/WalletContext';
import LeftSidebar from '@/components/layout/LeftSidebar';
import { ArrowLeft, Shield } from 'lucide-react';

type PilotPayload = {
  enabled: boolean;
  allowlist: string[];
  source: string;
  vars: { enabled: string; allowlist: string };
  note: string;
};

export default function PilotSettingsPage() {
  const { wallet, isConnected } = useWallet();
  const [data, setData] = useState<PilotPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErr(null);
      try {
        const res = await fetch('/api/pilot/status', { credentials: 'same-origin', cache: 'no-store' });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!cancelled) {
            setErr(res.status === 403 ? 'Owner only. Pilot controls are not visible on other accounts.' : j.error || 'Could not load pilot status');
            setData(null);
          }
          return;
        }
        if (!cancelled) setData(j as PilotPayload);
      } catch {
        if (!cancelled) setErr('Could not load pilot status');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [wallet?.address, isConnected]);

  return (
    <div className="flex min-h-screen text-[var(--text-primary)]">
      <div className="w-72 border-r border-[var(--border-color)] hidden lg:block flex-shrink-0">
        <LeftSidebar />
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-xl mx-auto px-6 py-10">
          <Link
            href="/settings"
            className="inline-flex items-center gap-1 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] mb-6"
          >
            <ArrowLeft className="w-4 h-4" /> Settings
          </Link>

          <div className="flex items-center gap-3 mb-2">
            <Shield className="w-7 h-7 text-[var(--brand-primary)]" />
            <h1 className="text-3xl font-bold tracking-tight">Pilot</h1>
          </div>
          <p className="text-sm text-[var(--text-secondary)] mb-8">
            Owner only. Kill switch off by default. Only allowlisted creator wallets can accept agent pay.
          </p>

          {loading && <p className="text-sm text-[var(--text-muted)]">Loading…</p>}
          {err && (
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-5 text-sm text-[var(--text-secondary)]">
              {err}
            </div>
          )}

          {data && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-6 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold">Agent pay kill switch</h2>
                    <p className="text-xs text-[var(--text-muted)] mt-1">
                      Env <code className="font-mono">{data.vars.enabled}</code> (source: {data.source})
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${
                      data.enabled
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                        : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border border-[var(--border-color)]'
                    }`}
                  >
                    {data.enabled ? 'On' : 'Off'}
                  </span>
                </div>
                <p className="text-sm text-[var(--text-secondary)]">
                  {data.enabled
                    ? 'Agent pay is enabled for allowlisted creator wallets only.'
                    : 'Agent pay is blocked for everyone. This is the safe default for production until Batch 3.'}
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-6 space-y-3">
                <h2 className="text-lg font-semibold">Creator wallet allowlist</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Env <code className="font-mono">{data.vars.allowlist}</code> — comma-separated classic addresses.
                </p>
                {data.allowlist.length === 0 ? (
                  <p className="text-sm text-[var(--text-secondary)]">Empty. Nobody can accept agent pay even if the switch is on.</p>
                ) : (
                  <ul className="space-y-2">
                    {data.allowlist.map((w) => (
                      <li key={w} className="font-mono text-xs break-all rounded-lg border border-[var(--border-color)] px-3 py-2">
                        {w}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <p className="text-xs text-[var(--text-muted)] leading-relaxed">{data.note}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
