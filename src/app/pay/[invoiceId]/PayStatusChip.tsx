import { payerStatusChip } from '@/lib/format-display';

/** "Status" + chip on the payer page. `paid` is the in-session verified flag. */
export default function PayStatusChip({ status, paid }: { status?: string | null; paid?: boolean }) {
  const chip = paid ? { label: 'Paid', tone: 'success' as const } : payerStatusChip(status);
  return (
    <div className="flex items-center gap-2 text-sm leading-5">
      <span className="text-[var(--text-2)]">Status</span>
      <span className={`chip chip--${chip.tone}`}>{chip.label}</span>
    </div>
  );
}
