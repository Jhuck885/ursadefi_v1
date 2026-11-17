'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import CreateInvoiceButton from '@/components/layout/CreateInvoiceButton';
import { FIRST_RUN_KEY } from '@/lib/signup';

/** One-time "Account created" banner after sign-up. Shown once, then cleared. */
export default function FirstRunBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem(FIRST_RUN_KEY) === '1') {
        sessionStorage.removeItem(FIRST_RUN_KEY);
        setShow(true);
      }
    } catch {
      /* storage blocked */
    }
  }, []);
  if (!show) return null;
  return (
    <div
      role="status"
      className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-3 text-sm"
    >
      <span className="flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4 text-[var(--brand-ink)]" aria-hidden />
        Account created. Create your first invoice.
      </span>
      <CreateInvoiceButton variant="inline" />
    </div>
  );
}
