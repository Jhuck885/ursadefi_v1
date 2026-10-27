import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { C, HOW_IT_WORKS } from '@/lib/site-copy';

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
    <main className="max-w-3xl mx-auto px-4 py-12 text-[var(--text-secondary)]">
      <Link href="/" className="inline-flex items-center gap-1.5 text-sm mb-8 hover:text-[var(--text-primary)]">
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to home
      </Link>
      <h1 className="text-4xl font-bold tracking-tight text-[var(--text-primary)] mb-3">About Ursa Invoice</h1>
      <p className="text-lg leading-relaxed mb-10">
        {C.C1} {C.C4}
      </p>

      <section className="mb-12 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-2xl p-6">
        <h2 className="text-lg font-semibold mb-4 text-[var(--text-primary)]">Key facts</h2>
        <dl className="grid gap-3 text-sm">
          {FACTS.map(([k, v]) => (
            <div key={k} className="flex flex-col sm:flex-row sm:gap-4">
              <dt className="text-[var(--text-muted)] sm:w-44 flex-shrink-0">{k}</dt>
              <dd className="text-[var(--text-primary)]">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mb-12">
        <h2 className="text-2xl font-semibold text-[var(--text-primary)] mb-4">How it works</h2>
        <ol className="space-y-3 list-decimal pl-5 leading-relaxed">
          {HOW_IT_WORKS.map((s) => (
            <li key={s.title}>
              <strong className="text-[var(--text-primary)]">{s.title}</strong> {s.body}
            </li>
          ))}
        </ol>
      </section>

      <p>
        More questions? <Link href="/faq" className="underline">Read the FAQ</Link>.
      </p>
    </main>
  );
}
