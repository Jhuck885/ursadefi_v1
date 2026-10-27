import type { Metadata } from 'next';
import Link from 'next/link';
import HomeClient from './HomeClient';
import { HOW_IT_WORKS, META, C } from '@/lib/site-copy';

export const metadata: Metadata = {
  title: { absolute: META.home.title },
  description: META.home.description,
  alternates: { canonical: '/' },
};

export default function Home() {
  return (
    <>
      <HomeClient />
      {/* Server-rendered summary so crawlers and AI engines that don't run JS see the facts. */}
      <section className="max-w-3xl mx-auto px-4 pb-16 text-[var(--text-secondary)]">
        <h2 className="text-2xl font-semibold text-[var(--text-primary)] mb-3">How Ursa Invoice works</h2>
        <p className="mb-4">
          {C.C1} {C.C2}
        </p>
        <ol className="space-y-3 list-decimal pl-5">
          {HOW_IT_WORKS.map((s) => (
            <li key={s.title}>
              <strong className="text-[var(--text-primary)]">{s.title}</strong> {s.body}
            </li>
          ))}
        </ol>
        <p className="mt-6">
          <Link href="/faq" className="underline">
            Read the FAQ
          </Link>
        </p>
      </section>
    </>
  );
}
