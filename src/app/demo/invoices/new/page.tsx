import InvoiceForm from '@/components/invoice/InvoiceForm';
import DemoAppFrame from '../../DemoAppFrame';
import { requireDemoPreview } from '../../guard';

export default function DemoNewInvoicePage() {
  requireDemoPreview();
  return (
    <DemoAppFrame>
      <div className="bg-[var(--bg-primary)] rounded-3xl p-6 sm:p-8 w-full max-w-lg mx-auto border border-[var(--border-color)]">
        <div className="mb-6">
          <h2 className="text-2xl font-bold">Create New Invoice</h2>
          <p className="text-[var(--text-secondary)] text-sm mt-1">Fill in the details below</p>
        </div>
        <InvoiceForm />
      </div>
    </DemoAppFrame>
  );
}
