'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import InvoiceForm from '@/components/invoice/InvoiceForm';

interface Props {
  /** 'fab' = floating action button (mobile), 'full' = full-width primary button */
  variant?: 'fab' | 'full' | 'inline';
  className?: string;
}

export default function CreateInvoiceButton({ variant = 'full', className = '' }: Props) {
  const [open, setOpen] = useState(false);

  const handleSuccess = () => {
    setOpen(false);
    window.dispatchEvent(new Event('invoices-updated'));
  };

  return (
    <>
      {variant === 'fab' ? (
        <button
          onClick={() => setOpen(true)}
          className={`fab ${className}`}
          aria-label="New Invoice"
        >
          <Plus className="w-6 h-6" strokeWidth={2.25} aria-hidden="true" />
        </button>
      ) : variant === 'inline' ? (
        <button
          onClick={() => setOpen(true)}
          className={`btn btn-sm btn-primary ${className}`}
        >
          New Invoice
        </button>
      ) : (
        <button
          onClick={() => setOpen(true)}
          className={`btn btn-primary w-full ${className}`}
        >
          Create New Invoice
        </button>
      )}

      {open && (
        <div className="fixed inset-0 bg-[color-mix(in_srgb,var(--text)_55%,transparent)] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="new-invoice-title">
          <div className="bg-[var(--bg)] rounded-t-[var(--r-lg)] sm:rounded-[var(--r-lg)] p-5 sm:p-6 w-full max-w-[480px] max-h-[92vh] sm:max-h-[95vh] overflow-y-auto border border-[var(--border)] relative">
            <button
              onClick={() => setOpen(false)}
              className="absolute top-4 right-4 grid h-11 w-11 place-items-center rounded-full text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface)] transition"
              aria-label="Close"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="mb-6 pr-12">
              <h2 id="new-invoice-title" className="ui-h2">Create New Invoice</h2>
              <p className="ui-meta mt-1">Fill in the details below</p>
            </div>

            <InvoiceForm onSuccess={handleSuccess} />
          </div>
        </div>
      )}
    </>
  );
}
