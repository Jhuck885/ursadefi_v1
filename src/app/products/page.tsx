import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ATTRIBUTION,
  HOLDINGS,
  INVOICE_CARD,
  PILOT,
  PILOT_HREF,
  POLARIS_CARD,
  PRODUCTS_META,
  PRODUCTS_PATH,
  productsLdJson,
} from '@/lib/products';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: { absolute: PRODUCTS_META.title },
  description: PRODUCTS_META.description,
  alternates: { canonical: PRODUCTS_PATH },
  openGraph: {
    title: PRODUCTS_META.title,
    description: PRODUCTS_META.description,
    url: PRODUCTS_PATH,
  },
  twitter: { title: PRODUCTS_META.title, description: PRODUCTS_META.description },
};

export default function ProductsPage() {
  return (
    <main className="text-[var(--text-primary)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: productsLdJson() }} />

      <section className="home-hero">
        <div className="home-wrap">
          <p className="home-eyebrow">{HOLDINGS}</p>
          <h1 className="home-h1">Products</h1>
          <p className="home-lede">
            Two products from {HOLDINGS}. Polaris One checks invoices for enterprise accounts payable teams.
            Ursa Invoice is how small businesses and freelancers bill on the XRP Ledger.
          </p>
        </div>
      </section>

      <section className="home-section" style={{ paddingTop: 0 }} aria-label="Ursa Holdings products">
        <div className="home-wrap">
          <div className="grid gap-6">
            <article className="home-card product-card-featured">
              <p className="home-eyebrow">{POLARIS_CARD.kicker}</p>
              <h2 className="home-h2">
                <Link href={POLARIS_CARD.href} className="hover:underline">
                  {POLARIS_CARD.name}
                </Link>
              </h2>
              <p className="home-lede">{POLARIS_CARD.lead}</p>
              <ul className="mt-6 space-y-2 list-none p-0 m-0 text-sm text-[var(--text-secondary)]">
                {POLARIS_CARD.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
              <p className="mt-6 text-sm text-[var(--text-secondary)] leading-relaxed">{POLARIS_CARD.note}</p>
              <div className="hero-cta-row mt-8">
                <Link href={POLARIS_CARD.href} className="btn-primary px-5 py-2.5 text-sm inline-flex items-center">
                  View Polaris One
                </Link>
                <Link href={PILOT_HREF} className="btn-outline px-5 py-2.5 text-sm inline-flex items-center">
                  {PILOT.label}
                </Link>
              </div>
            </article>

            <article className="home-card">
              <p className="home-eyebrow">{INVOICE_CARD.kicker}</p>
              <h2 className="text-2xl font-semibold tracking-tight">{INVOICE_CARD.name}</h2>
              <p className="mt-3 text-[var(--text-secondary)] leading-relaxed">{INVOICE_CARD.lead}</p>
              <p className="mt-3 text-[var(--text-secondary)] leading-relaxed">{INVOICE_CARD.audience}</p>
              <ul className="mt-6 space-y-2 list-disc pl-5 text-sm text-[var(--text-secondary)]">
                {INVOICE_CARD.facts.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
              <Link
                href={INVOICE_CARD.href}
                className="btn-outline mt-8 px-5 py-2.5 text-sm inline-flex items-center"
              >
                See Ursa Invoice
              </Link>
            </article>
          </div>

          <p className="mt-10 text-sm text-[var(--text-muted)] max-w-3xl">{ATTRIBUTION}</p>
        </div>
      </section>
    </main>
  );
}
