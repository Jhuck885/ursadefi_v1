'use client';
import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { upsertProfile } from '@/lib/supabase';
import { isDemoWallet, resetDemoLocalState } from '@/lib/demo';

interface Wallet {
  address: string;
  publicKey: string;
}

interface WalletContextType {
  wallet: Wallet | null;
  setWallet: (wallet: Wallet | null) => void;
  isConnected: boolean;
  disconnect: () => void;
  isReady: boolean;
  profileSynced: boolean;
}

const WalletContext = createContext<WalletContextType | undefined>(undefined);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [wallet, setWalletState] = useState<Wallet | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [profileSynced, setProfileSynced] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const finish = () => {
      if (!cancelled) setIsReady(true);
    };
    const saved = localStorage.getItem('xrpl_wallet');
    let parsed: Wallet | null = null;
    if (saved) {
      try {
        parsed = JSON.parse(saved);
      } catch {
        localStorage.removeItem('xrpl_wallet');
      }
    }
    // Demo mode stays fully client-side (no real wallet, no server session).
    if (parsed?.address && isDemoWallet(parsed.address)) {
      if (parsed.address === 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh') {
        // Legacy shared demo address: wipe and stay logged out
        resetDemoLocalState();
      } else {
        setWalletState(parsed);
      }
      finish();
      return () => {
        cancelled = true;
      };
    }
    // Real wallets: never trust localStorage. Ask the server for the verified session wallet.
    fetch('/api/auth/session', { cache: 'no-store', credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : { wallet: null }))
      .catch(() => ({ wallet: null }))
      .then((data: { wallet: string | null }) => {
        if (cancelled) return;
        if (data?.wallet) {
          const w = { address: data.wallet, publicKey: '' };
          localStorage.setItem('xrpl_wallet', JSON.stringify(w));
          setWalletState(w);
          upsertProfile(w.address, w.publicKey).then((res) => setProfileSynced(res.ok));
        } else {
          localStorage.removeItem('xrpl_wallet');
          setWalletState(null);
        }
        finish();
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setWallet = (newWallet: Wallet | null) => {
    if (newWallet?.address) {
      localStorage.setItem('xrpl_wallet', JSON.stringify(newWallet));
      setWalletState(newWallet);
      setProfileSynced(false);

      if (!isDemoWallet(newWallet.address)) {
        upsertProfile(newWallet.address, newWallet.publicKey).then((res) => {
          setProfileSynced(res.ok);
        });
      }
    } else {
      localStorage.removeItem('xrpl_wallet');
      setWalletState(null);
      setProfileSynced(false);
    }
  };

  const disconnect = () => {
    const addr = wallet?.address;
    // Leaving demo wipes any typed personal data from this browser
    if (isDemoWallet(addr)) {
      resetDemoLocalState();
    } else {
      localStorage.removeItem('xrpl_wallet');
      // Revoke the server session (auth_sessions) and clear the httpOnly cookie.
      fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    }
    setWalletState(null);
    setProfileSynced(false);
  };

  return (
    <WalletContext.Provider
      value={{
        wallet,
        setWallet,
        isConnected: !!wallet,
        disconnect,
        isReady,
        profileSynced,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet() {
  const context = useContext(WalletContext);
  if (context === undefined) {
    throw new Error('useWallet must be used within a WalletProvider');
  }
  return context;
}
