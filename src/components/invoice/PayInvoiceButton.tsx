'use client';

import { useEffect, useState } from 'react';
import { Invoice } from '@/types';
import { getAsset, SETTLEMENT_ASSETS, type AssetId } from '@/lib/stablecoins';
import { useToast } from '@/components/ui/Toast';
import { isDemoWallet } from '@/lib/demo';
import { useWallet } from '@/context/WalletContext';
import { XRP_PRICE_WARNING, XRP_UNAVAILABLE_MESSAGE } from '@/lib/invoice-xrp-quote';
import { isLegacyUsdcInvoice, LEGACY_USDC_UNPAID_MESSAGE } from '@/lib/legacy-usdc';

interface Props {
  invoice: Invoice;
  /** Called once the server has verified the payment (status -> paid_fee_due). */
  onPaid?: () => void;
  /**
   * When false, hide XRP and show RLUSD-only with a short fallback line.
   * Undefined is treated as false (fail closed) so a missing flag never offers a bad XRP quote.
   */
  xrpAvailable?: boolean;
}

export default function PayInvoiceButton({ invoice, onPaid, xrpAvailable }: Props) {
  const { wallet } = useWallet();
  const demo = isDemoWallet(wallet?.address);
  const { success, error, warning, info } = useToast();
  const [busy, setBusy] = useState(false);
  // RLUSD is the default; XRP is opt-in with a locked live quote.
  const [assetId, setAssetId] = useState<AssetId>('RLUSD');
  // Fail closed: missing/false → RLUSD only (Must: refuse XRP when liquidity/depth/spread fail).
  const offerXrp = xrpAvailable === true;
  const assets: AssetId[] = offerXrp ? SETTLEMENT_ASSETS : ['RLUSD'];

  useEffect(() => {
    if (!offerXrp && assetId !== 'RLUSD') setAssetId('RLUSD');
  }, [offerXrp, assetId]);

  const destination = invoice.receiver || invoice.recipient || '';

  const enableTrustline = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/xaman/enable-trustline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetId: offerXrp ? assetId : 'RLUSD' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'TrustSet failed');
      info(data.message || 'Approve TrustSet in Xaman');
      if (data.next) window.open(data.next, '_blank');
    } catch (e: any) {
      error(e.message || 'Could not open TrustSet');
    } finally {
      setBusy(false);
    }
  };

  /** Server reads the Xaman payload and marks the invoice paid only if it checks out. */
  const pollVerify = async (uuid: string) => {
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      try {
        const res = await fetch('/api/xaman/verify-payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uuid, invoiceId: invoice.id, payToken: invoice.pay_token }),
        });
        const d = await res.json().catch(() => ({}));
        if (d.paid) {
          success('Payment verified');
          onPaid?.();
          window.dispatchEvent(new Event('invoices-updated'));
          return;
        }
        if (res.status === 202) continue;
        if (d.reason === 'expired') {
          if (assetId === 'XRP') info('The XRP quote expired. Tap Pay XRP again for a fresh price.');
          return;
        }
        if (!res.ok) {
          if (res.status !== 429) warning(d.reason || d.error || 'Payment could not be verified');
          return;
        }
      } catch {}
    }
  };

  const pay = async () => {
    if (demo) {
      warning('Connect a real Xaman wallet to send stablecoin payments.');
      return;
    }
    if (!destination?.startsWith('r')) {
      warning('Invoice has no XRPL destination address.');
      return;
    }

    if (!invoice.pay_token) {
      warning('This invoice has no payment link token yet. Refresh the invoice list and try again.');
      return;
    }

    const payAsset: AssetId = offerXrp ? assetId : 'RLUSD';
    setBusy(true);
    try {
      const check = await fetch(
        `/api/xrpl/trustline?account=${encodeURIComponent(destination)}&asset=${payAsset}`
      );
      const line = await check.json();

      if (line.required && !line.ready) {
        warning(
          `${getAsset(assetId).symbol} is not enabled on the receiving wallet. The freelancer must approve a TrustSet first.`
        );
        setBusy(false);
        return;
      }

      const res = await fetch('/api/xaman/pay-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // Server loads amount and destination from the stored invoice.
          invoiceId: invoice.id,
          payToken: invoice.pay_token, // required: unguessable per-invoice token (0005)
          assetId: payAsset,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Payment payload failed');
      success(data.message || 'Open Xaman to pay');
      if (data.next) window.open(data.next, '_blank');
      if (data.uuid) void pollVerify(data.uuid);
    } catch (e: any) {
      error(e.message || 'Payment failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {isLegacyUsdcInvoice(invoice) && (
        <div role="status" className="alert-warning text-sm px-3 py-2 rounded-xl w-full" data-testid="legacy-usdc-banner">
          {LEGACY_USDC_UNPAID_MESSAGE}
        </div>
      )}
      {offerXrp && assetId === 'XRP' && (
        <p className="w-full text-xs text-amber-500" data-testid="xrp-price-warning">{XRP_PRICE_WARNING()}</p>
      )}
      {!offerXrp && (
        <p className="w-full text-xs text-[var(--text-secondary)]" data-testid="xrp-unavailable">
          {XRP_UNAVAILABLE_MESSAGE}
        </p>
      )}
      {offerXrp ? (
        <select
          value={assetId}
          onChange={(e) => setAssetId(e.target.value as AssetId)}
          className="text-xs bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-full px-3 py-1.5"
          data-testid="pay-asset"
        >
          {assets.map((id) => (
            <option key={id} value={id}>
              {getAsset(id).symbol}
            </option>
          ))}
        </select>
      ) : (
        <span
          className="text-xs bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-full px-3 py-1.5"
          data-testid="pay-asset-label"
        >
          RLUSD
        </span>
      )}
      <button
        type="button"
        onClick={pay}
        disabled={busy}
        className="btn-secondary text-xs px-3.5 py-1.5 disabled:opacity-50"
      >
        {busy ? 'Opening…' : `Pay ${getAsset(offerXrp ? assetId : 'RLUSD').symbol}`}
      </button>
      {getAsset(offerXrp ? assetId : 'RLUSD').kind === 'issued' && (
        <button
          type="button"
          onClick={enableTrustline}
          disabled={busy}
          className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] underline"
        >
          Enable {getAsset(offerXrp ? assetId : 'RLUSD').symbol} on my wallet
        </button>
      )}
    </div>
  );
}
