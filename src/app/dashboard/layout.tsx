'use client';

// src/app/dashboard/layout.tsx
import '../globals.css';
import LeftSidebar from '@/components/layout/LeftSidebar';
import RightSidebar from '@/components/layout/RightSidebar';
import CreateInvoiceButton from '@/components/layout/CreateInvoiceButton';
import MobileTabBar from '@/components/layout/MobileTabBar';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <div className="flex flex-1">
        {/* Left Sidebar — desktop only */}
        <aside className="w-64 bg-[var(--bg)] border-r border-[var(--border)] overflow-y-auto hidden min-[701px]:block flex-shrink-0">
          <LeftSidebar />
        </aside>

        {/* Center Feed */}
        <main className="flex-1 overflow-y-auto">
          <div className="g-main max-w-2xl mx-auto p-4 pt-8 pb-8">
            {children}
          </div>
        </main>

        {/* Right Sidebar — large screens only */}
        <aside className="w-80 bg-[var(--bg)] border-l border-[var(--border)] overflow-y-auto hidden lg:block flex-shrink-0">
          <RightSidebar />
        </aside>
      </div>

      {/* Mobile floating Create button */}
      <CreateInvoiceButton variant="fab" />

      {/* Mobile tab bar */}
      <MobileTabBar />
    </div>
  );
}
