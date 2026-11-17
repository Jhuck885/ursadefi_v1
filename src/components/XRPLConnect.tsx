'use client';

import { useState, useEffect } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { useWallet } from '@/context/WalletContext';

export type XamanFailure = 'expired' | 'rejected' | 'failed';

interface XRPLConnectProps {
  onConnect?: (wallet: { address: string; publicKey: string }) => void;
  /** Where to go after sign-in. null = stay; the caller routes. Default /dashboard. */
  redirectTo?: string | null;
  /** When set, the caller shows the failure (its own banner) instead of the inline line. */
  onFailed?: (kind: XamanFailure) => void;
}

export default function XRPLConnect({ onConnect, redirectTo = '/dashboard', onFailed }: XRPLConnectProps = {}) {
  const { setWallet } = useWallet();
  const [qrUrl, setQrUrl] = useState('');
  const [uuid, setUuid] = useState('');
  const [loading, setLoading] = useState(false);
  const [polling, setPolling] = useState(false);
  const [error, setError] = useState('');

  const generateXamanQR = async () => {
    setLoading(true);
    setError('');
    setQrUrl('');
    setUuid('');

    try {
      const res = await fetch('/api/auth/xaman/start', {
        method: 'POST',
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(
          res.status === 429
            ? 'Too many sign-in attempts. Please wait and try again.'
            : data.error || 'Failed to start Xaman sign-in'
        );
      }

      // QR encodes the Xaman sign-in link (no popup: scan, or tap the deep link on mobile).
      setQrUrl(data.next);
      setUuid(data.uuid);
      setPolling(true);
    } catch (err: any) {
      if (onFailed) {
        onFailed('failed');
        return;
      }
      setError(err.message || 'Failed to connect to Xaman');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!polling || !uuid) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch('/api/auth/xaman/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uuid }),
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const data = await res.json().catch(() => ({}));

        if (res.ok && data.wallet) {
          clearInterval(interval);
          setPolling(false);

          // Wallet comes from the server-verified session, never from the client.
          const wallet = { address: data.wallet as string, publicKey: '' };
          setWallet(wallet);
          onConnect?.(wallet);

          if (redirectTo) {
            setTimeout(() => {
              window.location.href = redirectTo;
            }, 300);
          }
          return;
        }

        if (res.ok && data.status === 'pending') return;

        clearInterval(interval);
        setPolling(false);
        setQrUrl('');
        setUuid('');
        if (onFailed) {
          onFailed(data.status === 'expired' ? 'expired' : data.status === 'rejected' ? 'rejected' : 'failed');
          return;
        }
        setError(
          data.status === 'expired'
            ? 'QR code expired. Please try again.'
            : data.status === 'rejected'
              ? 'Sign-in was declined or could not be verified.'
              : data.error || 'Sign-in failed. Please try again.'
        );
      } catch (err) {
        console.error('Polling error:', err);
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [polling, uuid, setWallet, onConnect, redirectTo, onFailed]);

  return (
    <div className="space-y-6">
      {!qrUrl ? (
        <div className="text-center space-y-3">
          <button
            onClick={generateXamanQR}
            disabled={loading}
            className="w-full py-3.5 rounded-full font-semibold transition disabled:opacity-60 btn-primary"
          >
            {loading ? 'Connecting to Xaman...' : 'Connect with Xaman'}
          </button>
          {error && <p className="text-danger text-xs mt-2">{error}</p>}
          <p className="text-[11px] text-[var(--text-muted)]">
            Only scan QR codes shown on ursadefi.com. Ursa Invoice will never send you a sign-in QR.
          </p>
        </div>
      ) : (
        <div className="space-y-4 text-center">
          <p className="text-sm text-[var(--text-secondary)]">Scan with Xaman on your iPhone</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Only scan QR codes shown on ursadefi.com. Ursa Invoice will never send you a sign-in QR.
          </p>
          <div className="inline-block p-4 bg-white rounded-2xl">
            <QRCodeCanvas value={qrUrl} size={220} />
          </div>
          <div className="space-y-1 text-xs text-[var(--text-muted)]">
            <p>1. Open Xaman app</p>
            <p>2. Tap camera icon</p>
            <p>3. Scan QR code</p>
            <p>4. Approve SignIn</p>
          </div>

          <a href={qrUrl} rel="noopener noreferrer" className="block text-xs text-[#14B8A6] underline">
            On this phone? Open in Xaman
          </a>

          {polling && <p className="text-xs text-[#14B8A6]">Waiting for approval in Xaman...</p>}

          <button
            onClick={() => {
              setQrUrl('');
              setUuid('');
              setPolling(false);
              setError('');
            }}
            className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            Back
          </button>
        </div>
      )}
    </div>
  );
}
