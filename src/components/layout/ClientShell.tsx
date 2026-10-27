'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Wordmark from '@/components/layout/Wordmark';
import { Moon, Sun } from 'lucide-react';
import { WalletProvider, useWallet } from '@/context/WalletContext';
import { ToastProvider } from '@/components/ui/Toast';
import { X_PROFILE_URL } from '@/lib/site-copy';
import RouteBackground from '@/components/background/RouteBackground';

function BrandLink() {
  const { wallet, isReady } = useWallet();
  const href = isReady && wallet?.address ? '/dashboard' : '/';

  return (
    <Link href={href} className="flex items-center gap-3" aria-label="Ursa Invoice home">
      {/* Primary wordmark in header; compact alternate under sm for dense chrome (spec-rev3). */}
      <Wordmark className="h-7 w-auto hidden sm:inline-flex" size="header" />
      <Wordmark className="h-7 w-auto sm:hidden" size="compact" />
    </Link>
  );
}

export default function ClientShell({ children }: { children: React.ReactNode }) {
  const [isDark, setIsDark] = useState(true);

  useEffect(() => {
    const saved = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const shouldBeDark = saved ? saved === 'dark' : prefersDark;

    setIsDark(shouldBeDark);

    if (shouldBeDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }

  }, []);

  const toggleTheme = () => {
    const newIsDark = !isDark;
    setIsDark(newIsDark);

    if (newIsDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  };

  return (
    <>
        <WalletProvider>
          <ToastProvider>
            <nav className="site-header fixed top-0 left-0 right-0 z-50 px-4 py-3 flex justify-between items-center">
              <div className="flex items-center gap-3 logo-wrapper">
                <BrandLink />
              </div>
              <div className="flex items-center gap-3">
                <Link
                  href="/blog"
                  className="site-nav-link text-sm"
                >
                  Blog
                </Link>
                <Link href="/faq" className="site-nav-link text-sm">
                  FAQ
                </Link>
                <Link
                  href="/help"
                  className="site-nav-link text-sm"
                >
                  About
                </Link>
                <button
                  onClick={toggleTheme}
                  className="p-2 rounded-xl border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] transition flex items-center justify-center"
                  aria-label="Toggle theme"
                >
                  {isDark ? <Sun size={18} className="text-yellow-400" /> : <Moon size={18} className="text-blue-400" />}
                </button>
              </div>
            </nav>
            <RouteBackground />
            <div className="relative z-[1] pt-16">{children}</div>
            <footer className="site-footer px-4 py-6 text-sm text-[var(--text-muted)] flex flex-wrap items-center gap-x-6 gap-y-2 justify-center">
              <Link href="/blog" className="site-nav-link">Blog</Link>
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
