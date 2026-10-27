import type { Metadata } from 'next';
import Link from 'next/link';
import { FAQ, HOW_IT_WORKS, META, faqJsonLd, ldJson } from '@/lib/site-copy';

export const metadata: Metadata = {
  title: { absolute: META.faq.title },
  description: META.faq.description,
  alternates: { canonical: '/faq' },
  openGraph: { title: META.faq.title, description: META.faq.description, url: '/faq' },
  twitter: { title: META.faq.title, description: META.faq.description },
};

// Server component: How it works + FAQ are in the server HTML, mirrored word for word in FAQPage JSON-LD.
export default function FaqPage() {
  return (
    <main className="max-w-3xl mx-auto px-4 py-12 text-[var(--text-secondary)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(faqJsonLd()) }} />
      <h1 className="text-4xl font-bold tracking-tight text-[var(--text-primary)] mb-8">How Ursa Invoice works</h1>

      <section id="how-it-works" className="mb-12">
        <h2 className="text-2xl font-semibold text-[var(--text-primary)] mb-4">How it works</h2>
        <ol className="space-y-4 list-decimal pl-5 leading-relaxed">
          {HOW_IT_WORKS.map((s) => (
            <li key={s.title}>
              <strong className="text-[var(--text-primary)]">{s.title}</strong> {s.body}
            </li>
          ))}
        </ol>
      </section>

      <section id="faq">
        <h2 className="text-2xl font-semibold text-[var(--text-primary)] mb-4">FAQ</h2>
        <div className="space-y-6">
          {FAQ.map((f, i) => (
            <div key={f.q} id={`q${i + 1}`}>
              <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-1">{f.q}</h3>
              <p className="leading-relaxed">
                <strong className="text-[var(--text-primary)]">{f.lead}</strong> {f.rest}
              </p>
            </div>
          ))}
        </div>
      </section>

      <p className="mt-12 text-sm">
        <Link href="/" className="underline">
          Back to home
        </Link>
      </p>
    </main>
  );
}
