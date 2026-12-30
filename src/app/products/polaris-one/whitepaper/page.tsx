import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import Markdown from '@/components/blog/Markdown';
import PolarisHeader from '@/components/polaris/PolarisHeader';
import { POLARIS_SCHEMA_VERSION } from '@/lib/polaris/changelog';
import { polarisLinks } from '@/lib/polaris/routes';
import { POLARIS_ROBOTS_META, polarisBreadcrumbLdJson } from '@/lib/polaris/seo';
import {
  getPolarisWhitepaper,
  POLARIS_WHITEPAPER_PATH,
  POLARIS_WHITEPAPER_PDF_FILE,
  POLARIS_WHITEPAPER_PDF_HREF,
} from '@/lib/polaris/whitepaper';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const polarisHost = h.get('x-polaris-host') === '1';
  const canonicalUrl = polarisHost ? 'https://polarisone.xyz/whitepaper' : POLARIS_WHITEPAPER_PATH;
  const paper = getPolarisWhitepaper();
  return {
    title: { absolute: 'Whitepaper (Rev 4) | PolarisOne' },
    description: paper.subtitle,
    robots: POLARIS_ROBOTS_META,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      type: 'article',
      siteName: 'PolarisOne',
      title: paper.title,
      description: paper.subtitle,
      url: canonicalUrl,
      publishedTime: paper.date,
    },
    twitter: {
      card: 'summary',
      title: paper.title,
      description: paper.subtitle,
    },
  };
}

export default async function PolarisWhitepaperPage() {
  const h = await headers();
  const polarisHost = h.get('x-polaris-host') === '1';
  const links = polarisLinks(polarisHost);
  const paper = getPolarisWhitepaper();
  const homePath = polarisHost ? '/' : '/products/polaris-one';
  const selfPath = polarisHost ? '/whitepaper' : POLARIS_WHITEPAPER_PATH;

  return (
    <div className="po-root">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: polarisBreadcrumbLdJson(polarisHost, [
            { name: 'PolarisOne', path: homePath },
            { name: 'Whitepaper (Rev 4)', path: selfPath },
          ]),
        }}
      />
      <PolarisHeader
        polarisHost={polarisHost}
        active="whitepaper"
        statusLabel={`WHITEPAPER & BLOG · SCHEMA ${POLARIS_SCHEMA_VERSION}`}
      />

      <p className="po-strip" role="note">
        RESEARCH &amp; ARCHITECTURE BRIEF · REV 3 · TWO CORE ENGINES: POLARIS ONE VERIFICATION + POLARIS-SYNC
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
            <a
              className="po-cta-primary"
              href={POLARIS_WHITEPAPER_PDF_HREF}
              download={POLARIS_WHITEPAPER_PDF_FILE}
            >
              Download PDF
            </a>
            <Link className="po-cta-secondary" href={`${links.home}#workbench`}>
              Try Live Sandbox
            </Link>
            <Link className="po-cta-secondary" href={links.verify}>
              Verify Receipt
            </Link>
            <Link className="po-cta-secondary" href={links.pilot}>
              Request Pilot
            </Link>
          </div>
        </aside>

        <article className="po-wp-article">
          <p className="po-micro po-amber">WHITEPAPER · RESEARCH POST · {paper.date}</p>
          <h1 className="po-wp-title">{paper.title}</h1>
          <p className="po-wp-dek">{paper.subtitle}</p>
          <div className="po-wp-meta-bar">
            <p className="po-wp-meta po-mono">{paper.byline}</p>
            <div className="po-wp-pdf-actions">
              <a
                className="po-cta-primary po-wp-pdf-btn"
                href={POLARIS_WHITEPAPER_PDF_HREF}
                download={POLARIS_WHITEPAPER_PDF_FILE}
              >
                Download PDF
              </a>
              <a
                className="po-cta-secondary po-wp-pdf-btn"
                href={POLARIS_WHITEPAPER_PDF_HREF}
                target="_blank"
                rel="noopener noreferrer"
              >
                View PDF
              </a>
              <span className="po-wp-pdf-note po-mono">White paper · 6 pages · Print-ready</span>
            </div>
          </div>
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
