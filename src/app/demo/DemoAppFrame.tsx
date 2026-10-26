import Link from 'next/link';
import LeftSidebar from '@/components/layout/LeftSidebar';
import RightSidebar from '@/components/layout/RightSidebar';
import { DEMO_SIDEBAR, DEMO_WALLET } from '@/lib/demo-fixtures';

/** Same three-column frame as src/app/dashboard/layout.tsx, fed with demo fixtures. */
export default function DemoAppFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <div className="flex flex-1">
        <aside className="w-64 bg-[var(--site-header)] border-r border-[var(--border-color)] overflow-y-auto hidden md:block flex-shrink-0">
          <LeftSidebar demoAddress={DEMO_WALLET} />
        </aside>
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-2xl mx-auto p-4 pt-8 pb-24 md:pb-0">{children}</div>
        </main>
        <aside className="w-80 bg-[var(--site-header)] border-l border-[var(--border-color)] overflow-y-auto hidden lg:block flex-shrink-0">
          <RightSidebar demo={DEMO_SIDEBAR} />
        </aside>
      </div>
      <Link
        href="/demo/invoices/new"
        className="fixed bottom-6 right-4 z-40 rounded-full btn-primary px-5 py-3 text-sm font-semibold shadow-lg md:hidden"
      >
        New Invoice
      </Link>
    </div>
  );
}
