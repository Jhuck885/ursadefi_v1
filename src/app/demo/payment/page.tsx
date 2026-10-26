import PayPageClient from '@/app/pay/[invoiceId]/PayPageClient';
import { DEMO_PAY_VIEW } from '@/lib/demo-fixtures';
import { requireDemoPreview } from '../guard';

export default function DemoPaymentPage() {
  requireDemoPreview();
  return <PayPageClient invoiceId={DEMO_PAY_VIEW.id} demo={{ view: DEMO_PAY_VIEW, paid: true }} />;
}
