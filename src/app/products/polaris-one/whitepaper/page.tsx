import type { Metadata } from 'next';
import Link from 'next/link';
import Markdown from '@/components/blog/Markdown';
import { POLARIS_SCHEMA_VERSION } from '@/lib/polaris/changelog';
import { getPolarisWhitepaper, POLARIS_WHITEPAPER_PATH } from '@/lib/polaris/whitepaper';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const paper = getPolarisWhitepaper();
  return {
    title: { absolute: `${paper.title} | Polaris One` },
    description: paper.subtitle,
    alternates: { canonical: POLARIS_WHITEPAPER_PATH },
    openGraph: {
      type: 'article',
      title: paper.title,
      description: paper.subtitle,
      url: POLARIS_WHITEPAPER_PATH,
      publishedTime: paper.date,
    },
    twitter: {
      card: 'summary',
      title: paper.title,
      description: paper.subtitle,
    },
  };
}

export default function PolarisWhitepaperPage() {
  const paper = getPolarisWhitepaper();

  return (
    <div className="po-root">
      <header className="po-top">
        <Link className="po-brand" href="/products/polaris-one" aria-label="Polaris One">
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <rect width="24" height="24" fill="#fb8b1e" />
            <path d="M12 3.5 14.2 9.2H20.2L15.4 12.7 17.2 18.6 12 15.2 6.8 18.6 8.6 12.7 3.8 9.2H9.8Z" fill="#000000" />
          </svg>
          <span className="po-word">POLARIS ONE</span>
        </Link>
        <div className="po-pills">
          <span className="po-pill-status">
            <span className="po-dot" aria-hidden="true" />
            WHITEPAPER &amp; BLOG · SCHEMA {POLARIS_SCHEMA_VERSION}
          </span>
          <Link className="po-pill-demo po-pill-link" href="/products/polaris-one">
            LIVE TERMINAL
          </Link>
        </div>
      </header>

      <p className="po-strip" role="note">
        RESEARCH &amp; ARCHITECTURE BRIEF · REV 2 · THREE SEPARATE LAYERS: URSA INVOICE · POLARIS ONE · POLARIS-SYNC
      </p>

      <main className="po-wp-shell">
        <aside className="po-wp-toc" aria-label="Contents">
          <p className="po-micro po-amber">CONTENTS</p>
          <nav>
            <ul>
              {paper.toc.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`}>{item.text}</a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="po-wp-aside-cta">
            <Link className="po-cta-primary" href="/products/polaris-one#workbench">
              Try Live Sandbox
            </Link>
            <Link className="po-cta-secondary" href="/products/polaris-one#pilot-request">
              Request Pilot
            </Link>
          </div>
        </aside>

        <article className="po-wp-article">
          <p className="po-micro po-amber">WHITEPAPER · RESEARCH POST · {paper.date}</p>
          <h1 className="po-wp-title">{paper.title}</h1>
          <p className="po-wp-dek">{paper.subtitle}</p>
          <p className="po-wp-meta po-mono">{paper.byline}</p>
          <div className="po-wp-body">
            <Markdown blocks={paper.body} />
          </div>
        </article>
      </main>

      <footer className="po-foot">
        <div className="po-foot-row">
          <strong>A product of Ursa Holdings</strong>
          <p>Polaris One and Ursa Invoice are separate products from Ursa Holdings. Neither operates, funds, or guarantees the other.</p>
        </div>
        <p className="po-foot-micro">Verdicts are advice. Your own rules decide payment.</p>
      </footer>
    </div>
  );
}
