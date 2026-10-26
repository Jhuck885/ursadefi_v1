import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { C } from '@/lib/site-copy';
import HowItWorksSteps from '@/components/site/HowItWorksSteps';

// About page, rebuilt from the canonical facts only (SuperGrok PR #19 B2). Product claims beyond
// C1-C15 stay off this page until VERT confirms each is shipping.
const FACTS: [string, string][] = [
  ['Product', C.C1],
  ['Who it is for', C.C2],
  ['Sign-in', C.C3],
  ['Settlement', C.C4],
  ['Platform fee', C.C5],
  ['Minimum invoice', C.C6],
  ['Who pays the fee', `${C.C7} ${C.C8}`],
  ['Keys and payments', C.C9],
  ['Tax and legal', C.C15],
];

export default function HelpPage() {
  return (
    <main className="mx-auto max-w-[728px] px-4 pb-24 pt-12 text-[var(--text-2)] min-[601px]:px-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 rounded-[var(--r-sm)] text-sm font-medium text-[var(--text-2)] transition-colors hover:text-[var(--text)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to home
      </Link>
      <h1 className="ui-h1 mb-3 mt-6">About UrsaDeFi</h1>
      <p className="ui-lede mb-12">
        {C.C1} {C.C4}
      </p>

      <section className="mb-12 rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] p-6">
        <h2 className="ui-h2 mb-4">Key facts</h2>
        <dl className="border-t border-[var(--border)] text-sm leading-[22px]">
          {FACTS.map(([k, v]) => (
            <div key={k} className="grid gap-1 border-b border-[var(--border)] py-3 last:border-b-0 sm:grid-cols-[180px_1fr] sm:gap-4">
              <dt className="font-medium text-[var(--text-3)]">{k}</dt>
              <dd className="text-[var(--text)]">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mb-12">
        <h2 className="ui-h2 mb-5">How it works</h2>
        <HowItWorksSteps />
      </section>

      <p>
        More questions?{' '}
        <Link href="/faq" className="ui-link">
          Read the FAQ
        </Link>
        .
      </p>
    </main>
  );
}
