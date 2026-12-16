'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import LeftSidebar from '@/components/layout/LeftSidebar';
import { useWallet } from '@/context/WalletContext';
import { KeyRound, ArrowLeft, RefreshCw, Plus } from 'lucide-react';
import { isDemoWallet } from '@/lib/demo';

type SaasApp = {
  id: string;
  name: string;
  api_key_prefix: string;
  mode: 'live' | 'test';
  webhook_url: string | null;
  max_invoice_usd: number;
  max_per_hour: number;
  max_open_per_customer: number;
  active: boolean;
  created_at: string;
};

export default function SaasAppsSettingsPage() {
  const { wallet, isConnected } = useWallet();
  const [apps, setApps] = useState<SaasApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [maxUsd, setMaxUsd] = useState('10000');
  const [maxHour, setMaxHour] = useState('60');
  const [maxOpen, setMaxOpen] = useState('3');
  const [busy, setBusy] = useState(false);

  const [createdSecrets, setCreatedSecrets] = useState<{ apiKey: string; webhookSecret?: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch('/api/data/apps', { credentials: 'same-origin', cache: 'no-store' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(d?.error || 'Sign in with your Xaman wallet to manage SaaS API keys.');
        setApps([]);
      } else {
        setApps(Array.isArray(d.data) ? d.data : []);
      }
    } catch {
      setErr('Could not load SaaS apps.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, wallet?.address, isConnected]);

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setCreatedSecrets(null);
    try {
      const res = await fetch('/api/data/apps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          name,
          webhook_url: webhookUrl || null,
          max_invoice_usd: Number(maxUsd),
          max_per_hour: Number(maxHour),
          max_open_per_customer: Number(maxOpen),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(d?.error || 'Could not create app.');
      } else {
        setCreatedSecrets({ apiKey: d.data.apiKey, webhookSecret: d.data.webhookSecret });
        setName('');
        setWebhookUrl('');
        await load();
      }
    } catch {
      setErr('Could not create app.');
    } finally {
      setBusy(false);
    }
  };

  const rotateKey = async (id: string) => {
    if (!confirm('Rotate this API key? The old key will stop working immediately.')) return;
    setErr(null);
    const res = await fetch('/api/data/apps', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ id }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) setErr(d?.error || 'Could not rotate key.');
    else {
      setCreatedSecrets({ apiKey: d.data.apiKey });
      await load();
    }
  };

  const toggleActive = async (app: SaasApp) => {
    setErr(null);
    const res = await fetch('/api/data/apps', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ id: app.id, active: !app.active }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) setErr(d?.error || 'Could not update app.');
    else await load();
  };

  return (
    <div className="flex min-h-screen text-[var(--text-primary)]">
      <div className="w-72 border-r border-[var(--border-color)] hidden lg:block flex-shrink-0">
        <LeftSidebar />
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-6 py-10 space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <KeyRound className="w-7 h-7 text-[var(--brand-primary)]" />
              <div>
                <h1 className="text-2xl font-bold tracking-tight">SaaS Checkout Keys</h1>
                <p className="text-xs text-[var(--text-secondary)]">
                  Connect your SaaS apps to UrsaDeFi via Bearer API keys and signed webhooks.
                </p>
              </div>
            </div>
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border border-[var(--border-color)] hover:bg-[var(--bg-secondary)]"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Settings
            </Link>
          </div>

          {err && (
            <div className="alert-danger text-sm" role="alert">
              {err}
            </div>
          )}

          {createdSecrets && (
            <div className="rounded-2xl border border-[var(--brand-primary)] bg-[var(--bg-secondary)] p-5 space-y-3">
              <div className="text-sm font-semibold">Save these credentials now (shown once):</div>
              <div>
                <div className="text-xs text-[var(--text-secondary)]">API Key (`Authorization: Bearer ...`)</div>
                <code className="block mt-1 p-2 rounded bg-[var(--bg-primary)] text-xs font-mono break-all select-all">
                  {createdSecrets.apiKey}
                </code>
              </div>
              {createdSecrets.webhookSecret && (
                <div>
                  <div className="text-xs text-[var(--text-secondary)]">Webhook Signing Secret (`Ursa-Signature`)</div>
                  <code className="block mt-1 p-2 rounded bg-[var(--bg-primary)] text-xs font-mono break-all select-all">
                    {createdSecrets.webhookSecret}
                  </code>
                </div>
              )}
            </div>
          )}

          {isConnected && !isDemoWallet(wallet?.address) && (
            <form
              onSubmit={onCreate}
              className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-2xl p-6 space-y-4"
            >
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Plus className="w-4 h-4" /> Register a SaaS App
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs space-y-1">
                  <span className="text-[var(--text-secondary)]">App Name</span>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Leviathan 3.0"
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-sm"
                  />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-[var(--text-secondary)]">Webhook URL (optional)</span>
                  <input
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://yourapp.com/api/webhooks/ursadefi"
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-sm"
                  />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <label className="text-xs space-y-1">
                  <span className="text-[var(--text-secondary)]">Max USD / invoice</span>
                  <input
                    type="number"
                    min={25}
                    value={maxUsd}
                    onChange={(e) => setMaxUsd(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-sm"
                  />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-[var(--text-secondary)]">Max checkouts / hr</span>
                  <input
                    type="number"
                    min={1}
                    value={maxHour}
                    onChange={(e) => setMaxHour(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-sm"
                  />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-[var(--text-secondary)]">Max open / customer</span>
                  <input
                    type="number"
                    min={1}
                    value={maxOpen}
                    onChange={(e) => setMaxOpen(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-sm"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 rounded-full btn-primary text-sm font-medium disabled:opacity-50"
              >
                {busy ? 'Creating…' : 'Create App & API Key'}
              </button>
            </form>
          )}

          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[var(--text-secondary)]">Your Registered Apps</h2>
            {loading ? (
              <p className="text-sm text-[var(--text-muted)]">Loading…</p>
            ) : apps.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No SaaS apps registered yet.</p>
            ) : (
              apps.map((a) => (
                <div
                  key={a.id}
                  className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="font-semibold flex items-center gap-2">
                      {a.name}
                      <span className="text-[11px] px-2 py-0.5 rounded-full border border-[var(--border-color)]">
                        {a.active ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-[var(--text-secondary)]">
                      {a.api_key_prefix}… · Max ${Number(a.max_invoice_usd).toFixed(0)} · {a.max_per_hour}/hr
                    </div>
                    {a.webhook_url && (
                      <div className="text-xs text-[var(--text-muted)] break-all">{a.webhook_url}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => rotateKey(a.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs border border-[var(--border-color)] hover:bg-[var(--bg-primary)]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Rotate Key
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleActive(a)}
                      className="px-3 py-1.5 rounded-full text-xs border border-[var(--border-color)] hover:bg-[var(--bg-primary)]"
                    >
                      {a.active ? 'Pause' : 'Enable'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
