'use client';

import { useState } from 'react';
import { Copy, Check } from 'lucide-react';

/** Copy-to-clipboard button: icon + "Copy", explicit aria-label, "Copied" announced via aria-live. */
export default function CopyButton({ value, ariaLabel, className = '' }: { value: string; ariaLabel: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          } catch {}
        }}
        className={`inline-flex h-8 flex-none items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 text-[13px] font-semibold leading-5 text-[var(--accent)] transition-colors hover:bg-[var(--surface)] ${className}`}
        aria-label={ariaLabel}
      >
        {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
        {done ? 'Copied' : 'Copy'}
      </button>
      <span aria-live="polite" className="sr-only-live">{done ? 'Copied' : ''}</span>
    </>
  );
}
