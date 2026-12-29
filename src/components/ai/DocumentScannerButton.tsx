'use client';

import { useRef, useState } from 'react';
import { Sparkles, Loader2 } from 'lucide-react';

export type ScannedExpenseData = {
  date: string | null;
  category: 'mileage' | 'food' | 'entertainment' | 'other';
  description: string;
  amount: number;
  distance: number | null;
  distanceUnit: 'mi' | 'km' | null;
};

export type ScannedInvoiceData = {
  invoiceName: string;
  to: string;
  description: string;
  amount: number;
  dueDate: string | null;
};

type Props =
  | {
      mode: 'expense';
      onScanned: (data: ScannedExpenseData) => void;
      className?: string;
    }
  | {
      mode: 'invoice';
      onScanned: (data: ScannedInvoiceData) => void;
      className?: string;
    };

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export default function DocumentScannerButton(props: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    if (file.size > 6 * 1024 * 1024) {
      setError('File must be 6 MB or smaller.');
      return;
    }
    setBusy(true);
    try {
      const contentBase64 = await fileToBase64(file);
      const res = await fetch('/api/ai/scan-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          mode: props.mode,
          media_type: file.type || 'application/pdf',
          content_base64: contentBase64,
        }),
      });
      const json = (await res.json()) as {
        extracted?: ScannedExpenseData | ScannedInvoiceData;
        message?: string;
        error?: string;
      };
      if (!res.ok || !json.extracted) {
        setError(json.message || json.error || 'Could not extract fields from document.');
        return;
      }
      if (props.mode === 'expense') {
        props.onScanned(json.extracted as ScannedExpenseData);
      } else {
        props.onScanned(json.extracted as ScannedInvoiceData);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={props.className}>
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition disabled:opacity-60"
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
        {busy ? 'Scanning with Gemini…' : props.mode === 'expense' ? 'Scan receipt (Gemini)' : 'Auto-fill from PDF / image (Gemini)'}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
          e.target.value = '';
        }}
      />
      {error && <p className="text-xs text-[var(--danger)] mt-1.5">{error}</p>}
    </div>
  );
}
