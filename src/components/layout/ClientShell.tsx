'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import BrandMark from '@/components/layout/BrandMark';
import { Moon, Sun } from 'lucide-react';
import { WalletProvider, useWallet } from '@/context/WalletContext';
import { ToastProvider } from '@/components/ui/Toast';
import { X_PROFILE_URL } from '@/lib/site-copy';

function BrandLink() {
  const { wallet, isReady } = useWallet();
  const href = isReady && wallet?.address ? '/dashboard' : '/';

  return (
    <Link href={href} className="flex items-center gap-3 rounded-[var(--r-sm)]">
      <BrandMark className="h-7 w-7" />
      <div className="hidden text-[13px] font-medium leading-5 text-[var(--text-2)] min-[601px]:block">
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

  const pathname = usePathname() ?? '';
  const current = (href: string) => (pathname === href || pathname.startsWith(`${href}/`) ? 'page' : undefined);

  return (
    <WalletProvider>
      <ToastProvider>
        <div className="flex min-h-[100dvh] flex-col">
          <nav className="site-header sticky top-0 z-50 flex items-center justify-between px-4 min-[601px]:px-6">
            <div className="logo-wrapper flex items-center gap-3">
              <BrandLink />
            </div>
            <div className="flex items-center gap-1">
              <Link href="/blog" className="site-nav-link" aria-current={current('/blog')}>
                Blog
              </Link>
              <Link href="/faq" className="site-nav-link" aria-current={current('/faq')}>
                FAQ
              </Link>
              <Link href="/help" className="site-nav-link" aria-current={current('/help')}>
                About
              </Link>
              <button onClick={toggleTheme} className="theme-toggle ml-2" aria-label="Toggle theme">
                {isDark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
              </button>
            </div>
          </nav>
          <div className="relative flex-1">{children}</div>
          <footer className="site-footer flex flex-wrap items-center justify-center gap-x-5 gap-y-3 px-6 py-6 text-[13px] font-medium leading-5 min-[601px]:gap-x-6">
            <Link href="/blog" aria-current={current('/blog')}>Blog</Link>
            <Link href="/faq" aria-current={current('/faq')}>FAQ</Link>
            <Link href="/help" aria-current={current('/help')}>About</Link>
            <Link href="/whitepaper" aria-current={current('/whitepaper')}>Whitepaper</Link>
            <a href={X_PROFILE_URL} target="_blank" rel="noopener noreferrer">
              X (@UrsaDeFi)
            </a>
            <span className="font-mono text-[var(--text-3)]">ursadefi.com</span>
          </footer>
        </div>
      </ToastProvider>
    </WalletProvider>
  );
}
