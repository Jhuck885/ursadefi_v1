'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import HeaderLockup from '@/components/layout/HeaderLockup';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { WalletProvider, useWallet } from '@/context/WalletContext';
import { ToastProvider } from '@/components/ui/Toast';
import { X_PROFILE_URL } from '@/lib/site-copy';
import { PUBLIC_NAV, isNavCurrent } from '@/lib/site-nav';
import RouteBackground from '@/components/background/RouteBackground';

function BrandLink() {
  const { wallet, isReady } = useWallet();
  const href = isReady && wallet?.address ? '/dashboard' : '/';

  return (
    <Link href={href} className="flex items-center gap-3" aria-label="Ursa Invoice home">
      <HeaderLockup />
    </Link>
  );
}

function SiteNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <>
      {PUBLIC_NAV.map((item) => {
        const current = isNavCurrent(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            className="site-nav-link"
            aria-current={current ? 'page' : undefined}
            onClick={onNavigate}
          >
            {item.label}
          </Link>
        );
      })}
    </>
  );
}

/** Logged out: Login (text) + Sign up (primary). Sign up moves into the menu sheet below 640px. */
function HeaderAuth() {
  const { wallet, isReady } = useWallet();
  if (isReady && wallet?.address) return null;
  return (
    <>
      <Link href="/login" className="site-nav-link">
        Login
      </Link>
      <Link href="/signup" className="btn-primary text-sm px-4 py-2 hidden sm:inline-flex items-center">
        Sign up
      </Link>
    </>
  );
}

function SheetSignup({ onNavigate }: { onNavigate: () => void }) {
  const { wallet, isReady } = useWallet();
  if (isReady && wallet?.address) return null;
  return (
    <Link href="/signup" className="btn-primary mb-2 py-3 text-center text-sm font-medium" onClick={onNavigate}>
      Sign up
    </Link>
  );
}

export default function ClientShell({ children, polarisHost = false }: { children: React.ReactNode; polarisHost?: boolean }) {
  const pathname = usePathname();
  if (polarisHost || pathname === '/products/polaris-one' || pathname.startsWith('/products/polaris-one/')) {
    return <>{children}</>;
  }
  return <UrsaInvoiceShell>{children}</UrsaInvoiceShell>;
}

function UrsaInvoiceShell({ children }: { children: React.ReactNode }) {
  const [isDark, setIsDark] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const shouldBeDark = saved ? saved === 'dark' : prefersDark;
    setIsDark(shouldBeDark);
    document.documentElement.classList.toggle('dark', shouldBeDark);
  }, []);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheetOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [sheetOpen]);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('theme', next ? 'dark' : 'light');
  };

  const closeSheet = () => setSheetOpen(false);

  return (
    <>
      <WalletProvider>
        <ToastProvider>
          <nav className="site-header fixed top-0 left-0 right-0 z-50 px-4 h-16 flex justify-between items-center">
            <div className="flex items-center gap-3 logo-wrapper">
              <BrandLink />
            </div>
            <div className="flex items-center gap-1 sm:gap-2">
              <div className="site-nav-desktop items-center gap-1">
                <SiteNav />
              </div>
              <HeaderAuth />
              <button
                type="button"
                onClick={toggleTheme}
                className="p-2 min-h-11 min-w-11 rounded-xl border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] transition flex items-center justify-center"
                aria-label="Toggle theme"
              >
                {isDark ? <Sun size={18} className="text-yellow-400" /> : <Moon size={18} className="text-blue-400" />}
              </button>
              <button
                type="button"
                className="site-nav-menu-btn p-2 min-h-11 min-w-11 rounded-xl border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] transition items-center justify-center"
                aria-label={sheetOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={sheetOpen}
                onClick={() => setSheetOpen((v) => !v)}
              >
                {sheetOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
            </div>
          </nav>

          {sheetOpen && (
            <>
              <button
                type="button"
                className="nav-sheet-backdrop"
                aria-label="Dismiss menu"
                onClick={closeSheet}
              />
              <div className="nav-sheet" role="dialog" aria-modal="true" aria-label="Site menu">
                <div className="flex justify-center mb-2" aria-hidden>
                  <span className="block w-10 h-1 rounded-full bg-[var(--border-color)]" />
                </div>
                <div className="flex flex-col gap-1">
                  <SheetSignup onNavigate={closeSheet} />
                  <SiteNav onNavigate={closeSheet} />
                </div>
              </div>
            </>
          )}

          <RouteBackground />
          <div className="relative z-[1] pt-16">{children}</div>
          <footer className="site-footer px-4 py-6 text-sm text-[var(--text-muted)] flex flex-wrap items-center gap-x-6 gap-y-2 justify-center">
            <Link href="/products" className="site-nav-link">Products</Link>
            <Link href="/blog" className="site-nav-link">Blog</Link>
            <Link href="/btc-sentiment" className="site-nav-link">Fear &amp; Greed</Link>
            <Link href="/faq" className="site-nav-link">FAQ</Link>
            <Link href="/help" className="site-nav-link">About</Link>
            <a href={X_PROFILE_URL} target="_blank" rel="noopener noreferrer" className="site-nav-link">
              X (@UrsaDeFi)
            </a>
            <span className="font-mono text-xs">ursadefi.com</span>
          </footer>
        </ToastProvider>
      </WalletProvider>
    </>
  );
}
