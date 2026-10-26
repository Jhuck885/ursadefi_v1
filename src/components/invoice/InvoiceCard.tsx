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
import { MIN_MINT_USD } from '@/lib/constants';
import { isSettled, isPaidFeeDue } from '@/lib/invoice-status';
import { fmtUsd, statusChip } from '@/lib/format-display';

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
    let text = `Just sent a $${amount} invoice to ${client} with @UrsaDeFi\n\nNon-custodial XRPL invoicing via @XamanWallet · settle in RLUSD, USDC, or XRP\n\n#XRPL #RLUSD #invoicing\n\nTry it: ursadefi.com`;
    if (localNftId) text += `\n\nMinted as XRPL NFT\n${bithomp}`;
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, '_blank');
  };

  const handleViewExplorer = () => {
    if (!localNftId) return;
    window.open(`https://bithomp.com/nft/${localNftId}`, '_blank');
  };

  const getStatusBadge = () => {
    const chip =
      localNftId || mintSigned
        ? statusChip('minted')
        : localStatus === 'burned'
          ? statusChip('burned')
          : settled
            ? statusChip('settled')
            : feeDue
              ? statusChip('paid_fee_due')
              : statusChip(localStatus);
    return <span className={`chip chip--${chip.tone}`}>{chip.label}</span>;
  };

  const canMint = Number(invoice.total) >= MIN_MINT_USD;
  const showMintButton = settled && !localNftId && !mintSigned && localStatus !== 'burned';
  const showMintLocked = !settled && !localNftId && !mintSigned && localStatus !== 'burned';

  return (
    <div className="g-card group relative" data-card>
      {showBurnConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
          <div className="bg-[var(--bg)] border border-[var(--border)] rounded-[var(--r-lg)] p-6 max-w-sm w-full" role="alertdialog" aria-modal="true">
            <h3 className="ui-h3 mb-2">Burn this NFT?</h3>
            <p className="text-sm text-[var(--text-2)] mb-6 leading-relaxed">
              This will permanently destroy the on-chain NFT for this invoice. This action{' '}
              <strong className="text-[var(--text)]">cannot be undone</strong>.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setShowBurnConfirm(false)} className="btn btn-sm btn-secondary flex-1">Cancel</button>
              <button onClick={handleBurn} className="btn btn-sm btn-destructive flex-1">Yes, Burn NFT</button>
            </div>
          </div>
        </div>
      )}

      <div className="flex justify-between items-start gap-3 mb-1">
        <div className="min-w-0">
          <div className="g-id">#{invoice.id}</div>
          <div className="g-amount mt-1">{fmtUsd(invoice.total)}</div>
          <div className="text-[15px] leading-6 text-[var(--text-2)] mt-1">
            To: <span className="font-semibold text-[var(--text)]">{invoice.to || (invoice as any).clientName}</span>
          </div>
        </div>
        <div className="flex-none">{getStatusBadge()}</div>
      </div>

      {invoice.description && (
        <div className="text-[15px] leading-6 text-[var(--text-2)] mb-4 line-clamp-2 pr-2">{invoice.description}</div>
      )}

      {!settled && (localStatus || 'draft') === 'draft' && (
        <div className="mb-4">
          <button type="button" onClick={handleMarkSent} className="btn btn-sm btn-accent-outline">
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
        <div className="mb-3 p-2 bg-[var(--surface)] rounded-[var(--r-sm)] text-xs font-mono break-all text-[var(--text-2)]">
          NFT: {localNftId.slice(0, 22)}...
          <button onClick={handleViewExplorer} className="ml-2 ui-link font-sans">View on Bithomp</button>
        </div>
      )}

      {statusMsg && <div className="mb-3 text-xs text-[var(--accent)]" role="status">{statusMsg}</div>}

      <div className="flex items-center gap-2 pt-4 border-t border-[var(--border)] mt-1 flex-wrap">
        <BrowserInvoicePDF invoice={invoice} compact />
        <span className="flex-1" aria-hidden="true" />
        {feeDue && (
          <Link href="/invoices" className="btn btn-sm btn-primary">Pay fee to unlock</Link>
        )}
        {showMintButton ? (
          <>
            <button onClick={handleMint} disabled={isMinting || !canMint} className="btn btn-sm btn-accent-outline" title={!canMint ? `Minimum $${MIN_MINT_USD} to mint` : undefined}>
              {isMinting ? 'Minting...' : 'Mint as XRPL NFT'}
            </button>
            {lastMintUuid && (
              <button onClick={handleManualCheck} className="btn btn-sm btn-accent-outline">Check Status</button>
            )}
          </>
        ) : showMintLocked ? (
          <button onClick={() => info(feeDue ? 'Pay the platform fee on Invoices to settle — then mint unlocks.' : 'Mark Paid on Invoices, pay the 1% fee, then mint.')} aria-disabled="true" className="btn btn-sm btn-locked">Mint (settle first)</button>
        ) : localNftId || mintSigned ? (
          <button onClick={confirmBurn} disabled={isBurning || !localNftId} className="btn btn-sm btn-secondary text-[var(--danger)] border-[var(--danger-border)]">
            {isBurning ? 'Burning...' : localNftId ? 'Burn NFT' : 'Minted'}
          </button>
        ) : null}
        {canCopyPayLink && (
          <button onClick={handleCopyPayLink} className="btn btn-sm btn-ghost" title="Copy the private payment link for your client">
            Copy pay link
          </button>
        )}
        <button onClick={handleShareToX} className="btn btn-sm btn-share-x">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="shrink-0" aria-hidden="true"><path d="M18.244 2.25l-7.451 8.502L4.5 2.25H1.5l7.5 8.5L1.5 21.75h3l6.75-7.5 6.75 7.5h3l-7.5-8.5 7.5-8.5z" /></svg>
          Share to X
        </button>
      </div>
      {invoice.local_only ? <LocalOnlyBadge invoice={invoice} /> : null}
    </div>
  );
}
