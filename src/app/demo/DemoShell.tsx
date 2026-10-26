'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

export const DEMO_NOTICE = 'Demo — nothing is sent';

const SCREENS = [
  { href: '/demo/dashboard', label: 'Dashboard' },
  { href: '/demo/invoices/new', label: 'Create invoice' },
  { href: '/demo/pay', label: 'Pay invoice' },
  { href: '/demo/payment', label: 'Payment received' },
];

/**
 * Wraps every /demo page:
 * - a visible "Demo preview" banner;
 * - click/submit guard: any button, link or form outside /demo is inert and shows DEMO_NOTICE;
 * - fetch guard: same-origin /api/* and cross-origin requests are refused while a demo page is open.
 */
export default function DemoShell({ children }: { children: React.ReactNode }) {
  const [notice, setNotice] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = () => {
    setNotice(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(false), 2500);
  };

  useEffect(() => {
    const original = window.fetch;
    const guarded: typeof window.fetch = (input, init) => {
      const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(raw, window.location.href);
      if (url.origin !== window.location.origin || url.pathname.startsWith('/api/')) {
        return Promise.reject(new Error('Demo preview: network request blocked'));
      }
      return original(input, init);
    };
    window.fetch = guarded;
    return () => {
      if (window.fetch === guarded) window.fetch = original;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const onClickCapture = (e: React.MouseEvent) => {
    const el = (e.target as HTMLElement).closest('a, button, [role="button"], input[type="submit"]');
    if (!el) return;
    const href = el.tagName === 'A' ? el.getAttribute('href') || '' : '';
    if (href === '/demo' || href.startsWith('/demo/')) return;
    e.preventDefault();
    e.stopPropagation();
    showNotice();
  };

  const onSubmitCapture = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    showNotice();
  };

  return (
    <div onClickCapture={onClickCapture} onSubmitCapture={onSubmitCapture} data-demo-preview>
      <div
        role="status"
        className="sticky top-16 z-40 border-b border-amber-500/50 bg-amber-500/15 px-4 py-2 text-sm text-[var(--text-primary)] backdrop-blur"
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold text-amber-500">Demo preview</span>
          <span className="text-[var(--text-secondary)]">
            Sample data (Demo Co). No wallet, no account, nothing is saved or sent.
          </span>
          <nav className="flex flex-wrap gap-3 text-xs">
            {SCREENS.map((s) => (
              <Link key={s.href} href={s.href} className="underline hover:no-underline">
                {s.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
      {children}
      {notice && (
        <div
          role="alert"
          className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-amber-500/60 bg-[var(--bg-primary)] px-4 py-2 text-sm text-amber-500 shadow-lg"
        >
          {DEMO_NOTICE}
        </div>
      )}
    </div>
  );
}
