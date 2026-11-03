'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Invoice } from '@/types';
import BrowserInvoicePDF from './BrowserInvoicePDF';
import LocalOnlyBadge from './LocalOnlyBadge';
import PayInvoiceButton from './PayInvoiceButton';
import { buildPayLink } from '@/lib/pay-link';
import { api } from '@/lib/data-client';
import { useToast } from '@/components/ui/Toast';
import { useWallet } from '@/context/WalletContext';
import { isDemoWallet } from '@/lib/demo';
import { MIN_MINT_USD, PLATFORM_FEE_PERCENT_LABEL } from '@/lib/constants';
import { isSettled, isPaidFeeDue, statusLabel } from '@/lib/invoice-status';
import StatusPill from '@/components/ui/StatusPill';
import { isLegacyUsdcInvoice, LEGACY_USDC_UNPAID_MESSAGE } from '@/lib/legacy-usdc';

interface Props {
  invoice: Invoice;
}

export default function InvoiceCard({ invoice }: Props) {
  const { wallet } = useWallet();
  const demo = isDemoWallet(wallet?.address);
  const { success, error, warning, info } = useToast();
  const [isMinting, setIsMinting] = useState(false);
  const [isBurning, setIsBurning] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [lastMintUuid, setLastMintUuid] = useState<string | null>(null);
  const [mintSigned, setMintSigned] = useState(false);
  const [showBurnConfirm, setShowBurnConfirm] = useState(false);

  const [localNftId, setLocalNftId] = useState<string | null>(invoice.nftoken_id || null);
  const [localStatus, setLocalStatus] = useState(invoice.status);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLocalNftId(invoice.nftoken_id || null);
    setLocalStatus(invoice.status);
    if (invoice.nftoken_id) setMintSigned(true);
  }, [invoice.nftoken_id, invoice.status]);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  }, []);

  /** draft -> sent (server checks ownership + allowed transition). Payment is only offered once sent. */
  const handleMarkSent = async () => {
    const persistLocal = () => {
      try {
        const existing: any[] = JSON.parse(localStorage.getItem('invoices') || '[]');
        localStorage.setItem('invoices', JSON.stringify(existing.map((i) => (i.id === invoice.id ? { ...i, status: 'sent' } : i))));
      } catch {}
    };
    if (!demo) {
      const { error: err } = await api.setInvoiceStatus(invoice.id, 'sent');
      if (err) {
        error(`Could not mark as sent: ${err}`);
        return;
      }
    }
    persistLocal();
    setLocalStatus('sent');
    window.dispatchEvent(new Event('invoices-updated'));
    success('Invoice marked as sent');
  };

  const settled = isSettled(localStatus) || Boolean(localNftId || mintSigned);
  const feeDue = isPaidFeeDue(localStatus) && !settled;

  const saveNftToInvoice = async (nftokenId: string, txHash: string) => {
    setLocalNftId(nftokenId);
    setLocalStatus('minted');
    setMintSigned(true);

    try {
      const existing: any[] = JSON.parse(localStorage.getItem('invoices') || '[]');
      const next = existing.map((i) =>
        i.id === invoice.id
          ? { ...i, nftoken_id: nftokenId, xrpl_tx_hash: txHash, status: 'minted' }
          : i
      );
      if (!existing.find((i) => i.id === invoice.id)) {
        next.unshift({ ...invoice, nftoken_id: nftokenId, xrpl_tx_hash: txHash, status: 'minted' });
      }
      localStorage.setItem('invoices', JSON.stringify(next));
    } catch (e) {
      console.warn('localStorage update failed', e);
    }

    if (!demo) {
      // Server verifies the mint tx on a validated ledger; retry while it is still pending.
      for (let i = 0; i < 10; i++) {
        const { error, code } = await api.setInvoiceStatus(invoice.id, 'minted', { nftoken_id: nftokenId, xrpl_tx_hash: txHash });
        if (!error) break;
        if (code !== 'TX_PENDING') {
          console.warn('Cloud NFT update failed', error);
          warning(error);
          break;
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
    }

    window.dispatchEvent(new Event('invoices-updated'));
  };

  const checkMintStatus = async (uuid: string) => {
    try {
      setStatusMsg('Checking transaction on ledger...');
      const resolveRes = await fetch('/api/xaman/resolve-mint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uuid, invoiceId: invoice.id }),
      });

      const resolveData = await resolveRes.json();

      if (resolveData.signed) {
        setMintSigned(true);
        setLocalStatus('minted');
      }

      if (resolveData.signed && resolveData.nftokenId) {
        setStatusMsg('Confirmed. Saving NFT...');
        await saveNftToInvoice(resolveData.nftokenId, resolveData.txid || '');
        setStatusMsg(null);
        setIsMinting(false);
        setLastMintUuid(null);
        success(`Mint confirmed · ${resolveData.nftokenId.slice(0, 12)}…`);
        return true;
      }

      if (resolveData.signed && !resolveData.nftokenId) {
        setStatusMsg('Signed on ledger. Fetching NFT ID...');
        return false;
      }

      if (resolveData.expired) {
        setStatusMsg(null);
        setIsMinting(false);
        setLastMintUuid(null);
        error('Xaman payload expired. Please try minting again.');
        return true;
      }

      setStatusMsg('Waiting for signature in Xaman...');
      return false;
    } catch (err) {
      console.error('checkMintStatus error', err);
      setStatusMsg('Could not reach server. Retrying...');
      return false;
    }
  };

  const startPolling = (uuid: string) => {
    setLastMintUuid(uuid);
    let attempts = 0;
    const maxAttempts = 90;

    const poll = async () => {
      attempts += 1;
      const done = await checkMintStatus(uuid);
      if (done) return;
      if (attempts >= maxAttempts) {
        setStatusMsg(null);
        setIsMinting(false);
        if (mintSigned) {
          warning('Mint signed. NFT ID still loading — refresh in a moment.');
        } else {
          warning('Timed out. If you already signed, click Check Status.');
        }
        return;
      }
      pollRef.current = setTimeout(poll, 2000);
    };

    pollRef.current = setTimeout(poll, 2500);
  };

  const handleMint = async () => {
    const total = Number(invoice.total) || 0;
    if (total < MIN_MINT_USD) {
      warning(`Minimum $${MIN_MINT_USD} to mint an NFT`);
      return;
    }
    if (!settled) {
      warning('Pay the platform fee after the client pays — mint unlocks when settled. Open Invoices.');
      return;
    }
    if (demo) {
      warning('Connect Xaman for real NFT minting — demo stays local only.');
      return;
    }

    setIsMinting(true);
    setMintSigned(false);
    setStatusMsg('Creating Xaman payload...');

    try {
      const res = await fetch('/api/xaman/mint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoice }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create mint payload');
      if (!data.next || !data.uuid) throw new Error('No Xaman deep link returned');
      setStatusMsg('Open Xaman and approve the mint...');
      info('Open Xaman and approve the mint');
      window.open(data.next, '_blank');
      startPolling(data.uuid);
    } catch (e: any) {
      console.error(e);
      setStatusMsg(null);
      setIsMinting(false);
      error(e.message || 'Mint failed');
    }
  };

  const handleManualCheck = async () => {
    if (!lastMintUuid) {
      warning('No recent mint to check. Start a new mint first.');
      return;
    }
    setIsMinting(true);
    await checkMintStatus(lastMintUuid);
  };

  const confirmBurn = () => setShowBurnConfirm(true);

  const handleBurn = async () => {
    if (!localNftId) return;
    setShowBurnConfirm(false);
    setIsBurning(true);
    setStatusMsg('Creating burn payload...');
    try {
      const res = await fetch('/api/xaman/burn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nftokenId: localNftId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create burn payload');
      if (!data.next) throw new Error('No Xaman deep link returned');
      setStatusMsg('Open Xaman and approve the burn...');
      info('Open Xaman and approve the burn');
      window.open(data.next, '_blank');
      // Server marks it burned only after the NFTokenBurn is validated on the ledger.
      const uuid = String(data.uuid || '');
      let verified = demo;
      for (let i = 0; !demo && i < 60; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const { error: err, code } = await api.setInvoiceStatus(invoice.id, 'burned', { payload_uuid: uuid });
        if (!err) {
          verified = true;
          break;
        }
        if (code !== 'TX_PENDING') {
          warning(err);
          break;
        }
      }
      if (verified) {
        setLocalNftId(null);
        setLocalStatus('burned');
        setMintSigned(false);
        try {
          const existing: any[] = JSON.parse(localStorage.getItem('invoices') || '[]');
          const next = existing.map((i) =>
            i.id === invoice.id ? { ...i, nftoken_id: null, status: 'burned' } : i
          );
          localStorage.setItem('invoices', JSON.stringify(next));
        } catch {}
        window.dispatchEvent(new Event('invoices-updated'));
        success('Invoice NFT burned');
      }
      setStatusMsg(null);
      setIsBurning(false);
    } catch (e: any) {
      console.error(e);
      setStatusMsg(null);
      setIsBurning(false);
      error(e.message || 'Burn failed');
    }
  };

  const payLink = buildPayLink(invoice.id, invoice.pay_token);
  const canCopyPayLink = !invoice.local_only && !!payLink && ['sent', 'overdue'].includes(String(localStatus || '').toLowerCase());
  const handleCopyPayLink = async () => {
    if (!payLink) return;
    try {
      await navigator.clipboard.writeText(payLink);
      success('Pay link copied. Send it only to your client: it lets them pay this invoice.');
    } catch {
      error('Could not copy the pay link');
    }
  };

  const handleShareToX = () => {
    const amount = invoice.total;
    const client = invoice.to || (invoice as any).clientName || 'client';
    const bithomp = localNftId ? `https://bithomp.com/nft/${localNftId}` : '';
    let text = `Just sent a $${amount} invoice to ${client} with @UrsaDeFi\n\nWallet to wallet on the XRP Ledger via @XamanWallet · settle in RLUSD or XRP\n\n#XRPL #RLUSD #invoicing\n\nTry it: ursadefi.com`;
    if (localNftId) text += `\n\nMinted as XRPL NFT\n${bithomp}`;
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, '_blank');
  };

  const handleViewExplorer = () => {
    if (!localNftId) return;
    window.open(`https://bithomp.com/nft/${localNftId}`, '_blank');
  };

  const getStatusBadge = () => {
    if (localNftId || mintSigned) return <StatusPill status="minted" minted />;
    if (localStatus === 'burned') return <StatusPill status="burned" />;
    if (settled) return <StatusPill status="settled" />;
    if (feeDue) return <StatusPill status={localStatus || 'paid_fee_due'} />;
    return <StatusPill status={localStatus} />;
  };

  const canMint = Number(invoice.total) >= MIN_MINT_USD;
  const showMintButton = settled && !localNftId && !mintSigned && localStatus !== 'burned';
  const showMintLocked = !settled && !localNftId && !mintSigned && localStatus !== 'burned';

  return (
    <div className="border border-[var(--card-border)] rounded-3xl p-5 bg-[var(--card-bg)] hover:border-[var(--brand-primary)]/40 transition-all group relative" data-card>
      {isLegacyUsdcInvoice(invoice) && !String(invoice.status||'').includes('paid') && (
        <div role="status" className="alert-warning text-sm px-3 py-2 mb-3 rounded-xl">{LEGACY_USDC_UNPAID_MESSAGE}</div>
      )}
      {showBurnConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
          <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-2xl p-6 max-w-sm w-full shadow-xl">
            <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-2">Burn this NFT?</h3>
            <p className="text-sm text-[var(--text-secondary)] mb-6 leading-relaxed">
              This will permanently destroy the on-chain NFT for this invoice. This action{' '}
              <strong className="text-[var(--text-primary)]">cannot be undone</strong>.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setShowBurnConfirm(false)} className="flex-1 py-2.5 rounded-full border border-[var(--border-color)] text-sm hover:bg-[var(--bg-primary)] transition">Cancel</button>
              <button onClick={handleBurn} className="flex-1 py-2.5 rounded-full bg-red-600 hover:bg-red-500 text-white text-sm font-medium transition">Yes, Burn NFT</button>
            </div>
          </div>
        </div>
      )}

      <div className="flex justify-between items-start mb-3">
        <div>
          <div className="font-mono text-[10px] text-[var(--text-muted)] tracking-[1px]">#{invoice.id}</div>
          <div className="text-3xl font-semibold tracking-[-1.5px] mt-1 text-[var(--text-primary)]">${invoice.total}</div>
          <div className="text-sm text-[var(--text-secondary)] mt-0.5">
            To: <span className="font-medium text-[var(--text-primary)]">{invoice.to || (invoice as any).clientName}</span>
          </div>
        </div>
        <div className="mt-1">{getStatusBadge()}</div>
      </div>

      {(invoice.payer === 'agent' || (invoice as { paidBy?: string }).paidBy === 'agent') && (
        <div
          className="mb-3 rounded-xl border px-3 py-2 text-sm"
          style={{ borderColor: 'rgba(20,184,166,0.45)', background: 'rgba(20,184,166,0.08)' }}
          data-testid="paid-by-agent-banner"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[var(--text-primary)]">Paid by agent</span>
            <span
              className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{ background: '#CCEFEC', color: '#0D6B63', border: '1px solid rgba(20,184,166,0.45)' }}
            >
              Agent
            </span>
            {process.env.NEXT_PUBLIC_XRPL_NETWORK === 'testnet' ? (
              <span
                className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ color: '#7A4A00', border: '1px solid #D4A017', background: 'rgba(212,160,23,0.12)' }}
                data-testid="testnet-pill"
              >
                Testnet
              </span>
            ) : null}
          </div>
          {feeDue && (
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Forward your {PLATFORM_FEE_PERCENT_LABEL} fee (RLUSD or XRP) to keep invoicing. Invoices are $25 minimum. · Paid on XRPL.
            </p>
          )}
          {process.env.NEXT_PUBLIC_XRPL_NETWORK === 'testnet' ? (
            <p className="text-xs text-[var(--text-3)] mt-1" data-testid="testnet-funds-note">Test funds. No real value.</p>
          ) : null}
        </div>
      )}

      {invoice.description && (
        <div className="text-sm text-[var(--text-secondary)] mb-4 line-clamp-2 pr-2">{invoice.description}</div>
      )}

      {!settled && (localStatus || 'draft') === 'draft' && (
        <div className="mb-4">
          <button type="button" onClick={handleMarkSent} className="btn-secondary text-xs px-3.5 py-1.5">
            Mark as sent (enable payment)
          </button>
        </div>
      )}

      {!settled && ['sent', 'overdue'].includes(String(localStatus || '')) && (
        <div className="mb-4">
          <PayInvoiceButton invoice={{ ...invoice, status: localStatus }} onPaid={() => setLocalStatus('paid_fee_due')} />
        </div>
      )}

      {localNftId && (
        <div className="mb-3 p-2 bg-[var(--bg-tertiary)] rounded-xl text-xs font-mono break-all">
          NFT: {localNftId.slice(0, 22)}...
          <button onClick={handleViewExplorer} className="ml-2 text-[var(--brand-primary)] underline hover:no-underline">View on Bithomp</button>
        </div>
      )}

      {statusMsg && <div className="mb-3 text-xs text-[var(--brand-primary)] animate-pulse">{statusMsg}</div>}

      <div className="flex items-center gap-2 pt-3 border-t border-[var(--border-color)] mt-1 flex-wrap">
        <div className="flex-1">
          <BrowserInvoicePDF invoice={invoice} compact />
        </div>
        {feeDue && (
          <Link href="/invoices" className="btn-secondary text-xs px-3.5 py-1.5 bg-amber-600/15 text-amber-500 border-amber-500/30">Pay fee to unlock</Link>
        )}
        {showMintButton ? (
          <>
            <button onClick={handleMint} disabled={isMinting || !canMint} className="btn-secondary text-xs px-3.5 py-1.5 disabled:opacity-50" title={!canMint ? `Minimum $${MIN_MINT_USD} to mint` : undefined}>
              {isMinting ? 'Minting...' : 'Mint as XRPL NFT'}
            </button>
            {lastMintUuid && (
              <button onClick={handleManualCheck} className="btn-secondary text-xs px-3.5 py-1.5 border-[var(--brand-primary)]/40 text-[var(--brand-primary)]">Check Status</button>
            )}
          </>
        ) : showMintLocked ? (
          <button onClick={() => info(feeDue ? 'Pay the platform fee on Invoices to settle — then mint unlocks.' : `Mark Paid on Invoices, pay the ${PLATFORM_FEE_PERCENT_LABEL} fee, then mint.`)} className="btn-secondary text-xs px-3.5 py-1.5 opacity-70">Mint (settle first)</button>
        ) : localNftId || mintSigned ? (
          <button onClick={confirmBurn} disabled={isBurning || !localNftId} className="btn-secondary text-xs px-3.5 py-1.5 bg-[var(--danger-bg)] hover:opacity-90 text-[var(--danger)] border-[var(--danger-border)] disabled:opacity-50">
            {isBurning ? 'Burning...' : localNftId ? 'Burn NFT' : 'Minted'}
          </button>
        ) : null}
        {canCopyPayLink && (
          <button onClick={handleCopyPayLink} className="btn-secondary text-xs px-3.5 py-1.5" title="Copy the private payment link for your client">
            Copy pay link
          </button>
        )}
        <button onClick={handleShareToX} className="btn-share-x text-xs px-3.5 py-1.5">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" className="shrink-0"><path d="M18.244 2.25l-7.451 8.502L4.5 2.25H1.5l7.5 8.5L1.5 21.75h3l6.75-7.5 6.75 7.5h3l-7.5-8.5 7.5-8.5z" /></svg>
          Share to X
        </button>
      </div>
      {invoice.local_only ? <LocalOnlyBadge invoice={invoice} /> : null}
    </div>
  );
}
