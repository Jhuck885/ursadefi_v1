'use client';

import { isPaidFeeDue, isSettled, statusLabel } from '@/lib/invoice-status';

type Tone = 'draft' | 'sent' | 'overdue' | 'fee' | 'settled' | 'minted' | 'burned' | 'agent';

function toneFor(status?: string | null, opts?: { minted?: boolean; agent?: boolean }): Tone {
  if (opts?.agent && isPaidFeeDue(status) && !isSettled(status)) return 'agent';
  if (opts?.minted || (status || '').toLowerCase() === 'minted') return 'minted';
  const s = (status || 'draft').toLowerCase();
  if (s === 'burned') return 'burned';
  if (isSettled(status)) return 'settled';
  if (isPaidFeeDue(status)) return 'fee';
  if (s === 'overdue') return 'overdue';
  if (s === 'sent') return 'sent';
  return 'draft';
}

const LABEL: Record<Tone, string> = {
  draft: 'Draft',
  sent: 'Sent',
  overdue: 'Overdue',
  fee: 'Fee due',
  settled: 'Settled',
  minted: 'Minted',
  burned: 'Burned',
  agent: 'Agent',
};

/** Shared invoice status pill (app P0-1). Min 12px; AA-safe tokens. */
export default function StatusPill({
  status,
  minted,
  agent,
  label,
  className = '',
}: {
  status?: string | null;
  minted?: boolean;
  agent?: boolean;
  /** Override label (e.g. statusLabel(status)). */
  label?: string;
  className?: string;
}) {
  const tone = toneFor(status, { minted, agent });
  const text = label ?? (tone === 'agent' ? 'Agent' : statusLabel(status));
  return (
    <span className={`status-pill status-pill--${tone} ${className}`.trim()} data-testid="status-pill" data-tone={tone}>
      {text || LABEL[tone]}
    </span>
  );
}
