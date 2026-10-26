import Link from 'next/link';
import { requireDemoPreview } from './guard';

const SCREENS = [
  { href: '/demo/dashboard', label: 'Dashboard', note: 'Activity feed, sidebars and invoice cards in each status' },
  { href: '/demo/invoices/new', label: 'Create invoice', note: 'The new-invoice form' },
  { href: '/demo/pay', label: 'Pay invoice', note: 'What a client sees when they open a pay link' },
  { href: '/demo/payment', label: 'Payment received', note: 'The pay page after payment is verified' },
];

export default function DemoIndexPage() {
  requireDemoPreview();
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="mb-2 text-3xl font-bold tracking-tighter">UrsaDeFi demo preview</h1>
      <p className="mb-6 text-sm text-[var(--text-secondary)]">
        View-only screens with sample data. Buttons are inert.
      </p>
      <ul className="space-y-3">
        {SCREENS.map((s) => (
          <li key={s.href}>
            <Link
              href={s.href}
              className="block rounded-2xl border border-[var(--border-color)] p-4 hover:border-[var(--brand-primary)]/40"
            >
              <div className="font-semibold">{s.label}</div>
              <div className="text-sm text-[var(--text-secondary)]">{s.note}</div>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
