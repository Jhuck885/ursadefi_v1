'use client';

import { FileText } from 'lucide-react';
import { useState, useEffect } from 'react';
import InvoiceCard from './InvoiceCard';
import { Invoice } from '@/types';
import { api } from '@/lib/data-client';
import { useWallet } from '@/context/WalletContext';
import { isDemoWallet } from '@/lib/demo';

export default function InvoiceFeed() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const { wallet, isConnected } = useWallet();

  const loadFromLocal = (): Invoice[] => {
    try {
      return JSON.parse(localStorage.getItem('invoices') || '[]');
    } catch {
      return [];
    }
  };

  const loadFromSupabase = async (walletAddress: string): Promise<Invoice[] | null> => {
    // Demo shares one address — never pull anyone's cloud history into demo
    if (isDemoWallet(walletAddress)) return [];

    try {
      const { data, error } = await api.listInvoices();

      if (error || !data) return null;

      return data.map((row: any) => ({
        id: row.id,
        from: row.from_name || '',
        to: row.to_name || '',
        items: row.items || [],
        total: row.total || 0,
        xrpAmount: row.xrp_amount || 0,
        receiver: row.receiver || '',
        dueDate: row.due_date || '',
        description: row.description || '',
        status: row.status || 'draft',
        nftoken_id: row.nftoken_id || null,
        nft_uri: row.nft_uri || null,
        xrpl_tx_hash: row.xrpl_tx_hash || null,
        created_at: row.created_at,
        subtotal: row.subtotal || row.total || 0,
        pay_token: row.pay_token ?? null,
        destination_tag: row.destination_tag ?? null,
      }));
    } catch (err) {
      console.error('Failed to load invoices from Supabase:', err);
      return null;
    }
  };

  const mergeInvoices = (local: Invoice[], remote: Invoice[], markLocal = false): Invoice[] => {
    const map = new Map<string, Invoice>();

    remote.forEach((inv) => map.set(inv.id, inv));

    local.forEach((inv) => {
      const existing = map.get(inv.id);
      if (!existing) {
        map.set(inv.id, markLocal ? { ...inv, local_only: true } : inv);
      } else {
        const preferLocal =
          inv.nftoken_id ||
          (inv.status === 'minted' && existing.status !== 'minted') ||
          (inv.status === 'activated' && existing.status === 'draft');

        map.set(inv.id, { ...(preferLocal ? { ...existing, ...inv } : { ...inv, ...existing }), local_only: false });
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      const da = a.created_at ? new Date(a.created_at).getTime() : 0;
      const db = b.created_at ? new Date(b.created_at).getTime() : 0;
      return db - da;
    });
  };

  const loadInvoices = async () => {
    setLoading(true);

    const local = loadFromLocal();

    if (isConnected && wallet?.address && !isDemoWallet(wallet.address)) {
      const remote = await loadFromSupabase(wallet.address);
      // Only mark local-only when the server list was actually read.
      setInvoices(remote === null ? local : mergeInvoices(local, remote, true));
    } else {
      setInvoices(local);
    }

    setLoading(false);
  };

  useEffect(() => {
    loadInvoices();

    const handleUpdate = () => loadInvoices();
    window.addEventListener('invoices-updated', handleUpdate);

    return () => {
      window.removeEventListener('invoices-updated', handleUpdate);
    };
  }, [wallet?.address, isConnected]);

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto pt-8 px-4">
        <div className="py-10 text-center text-[var(--text-2)]">Loading your invoices...</div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 pt-8 overflow-y-auto h-[calc(100vh-4rem)] px-4">
      {invoices.length === 0 && (
        <div className="ui-empty max-w-none">
          <div className="ui-empty__icon" aria-hidden="true">
            <FileText className="h-5 w-5" />
          </div>
          <p className="text-[var(--text-2)]">Create your first invoice from Quick Actions.</p>
        </div>
      )}
      {invoices.map((inv) => (
        <InvoiceCard key={inv.id} invoice={inv} />
      ))}
    </div>
  );
}
