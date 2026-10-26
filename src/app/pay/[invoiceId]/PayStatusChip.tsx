import { isPayerPaid, payerStatusChip } from '@/lib/format-display';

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

/** Line shown when the invoice can't be paid here: "has been paid" for the payer-paid statuses, else the old line. */
export function PayClosedNote({ status }: { status?: string | null }) {
  return (
    <p className="text-sm text-[var(--text-2)]">
      {isPayerPaid(status) ? 'This invoice has been paid.' : 'This invoice is not open for payment.'}
    </p>
  );
}
