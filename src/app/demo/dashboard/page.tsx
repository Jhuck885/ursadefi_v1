import Link from 'next/link';
import InvoiceCard from '@/components/invoice/InvoiceCard';
import { ProfileBannerView } from '@/components/dashboard/ProfileBanner';
import { DEMO_COMPANY, DEMO_INVOICES } from '@/lib/demo-fixtures';
import DemoAppFrame from '../DemoAppFrame';
import { requireDemoPreview } from '../guard';

export default function DemoDashboardPage() {
  requireDemoPreview();
  return (
    <DemoAppFrame>
      <div className="max-w-2xl mx-auto px-4 pt-2 pb-20">
        <ProfileBannerView name={DEMO_COMPANY} sub="@democo · sample data" />
        <div className="mb-6 flex items-center justify-between gap-4">
          <h1 className="text-3xl font-bold tracking-tighter">Activity</h1>
          <Link
            href="/demo/invoices/new"
            className="inline-flex items-center gap-2 px-5 py-2.5 btn-primary rounded-full text-sm font-semibold transition"
          >
            New Invoice
          </Link>
        </div>
        <div className="space-y-6 pt-8">
          {DEMO_INVOICES.map((inv) => (
            <InvoiceCard key={inv.id} invoice={inv} />
          ))}
        </div>
      </div>
    </DemoAppFrame>
  );
}
