'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import BrandMark from '@/components/layout/BrandMark';
import { Moon, Sun } from 'lucide-react';
import { WalletProvider, useWallet } from '@/context/WalletContext';
import { ToastProvider } from '@/components/ui/Toast';
import { X_PROFILE_URL } from '@/lib/site-copy';

function BrandLink() {
  const { wallet, isReady } = useWallet();
  const href = isReady && wallet?.address ? '/dashboard' : '/';

  return (
    <Link href={href} className="flex items-center gap-3">
      <BrandMark className="h-8 w-8" />
      <div className="text-xs text-[var(--text-secondary)] hidden sm:block">
        Invoicing on the XRP Ledger
      </div>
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
            <nav className="fixed top-0 left-0 right-0 z-50 bg-[var(--bg-primary)]/95 border-b border-[var(--border-color)] px-4 py-3 flex justify-between items-center backdrop-blur">
              <div className="flex items-center gap-3 logo-wrapper">
                <BrandLink />
              </div>
              <div className="flex items-center gap-3">
                <Link
                  href="/blog"
                  className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                >
                  Blog
                </Link>
                <Link
                  href="/help"
                  className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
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
            <div className="pt-16">{children}</div>
            <footer className="border-t border-[var(--border-color)] px-4 py-6 text-sm text-[var(--text-secondary)] flex flex-wrap gap-4 justify-center">
              <Link href="/blog" className="hover:text-[var(--text-primary)]">Blog</Link>
              <Link href="/faq" className="hover:text-[var(--text-primary)]">FAQ</Link>
              <a href={X_PROFILE_URL} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--text-primary)]">
                X (@UrsaDeFi)
              </a>
            </footer>
          </ToastProvider>
        </WalletProvider>
    </>
  );
}
