import type { Metadata } from 'next';
import ResearchNote from '@/components/whitepaper/ResearchNote';
import {
  PAPER_DATE,
  PAPER_PATH,
  PAPER_PUBLISHER,
  PDF_FILE,
  PDF_HREF,
  articleJsonLd,
  getPaper,
} from '@/lib/whitepaper/bitcoin-treasury';
import { ldJson } from '@/lib/site-copy';
import '../research-note.css';

export const dynamic = 'force-static';

export function generateMetadata(): Metadata {
  const paper = getPaper();
  // Root layout has no title template, but use absolute so this never inherits "| Ursa Invoice".
  const title = `${paper.title} | ${PAPER_PUBLISHER}`;
  return {
    title: { absolute: title },
    description: paper.summary,
    alternates: { canonical: PAPER_PATH },
    authors: [{ name: paper.author }],
    openGraph: {
      type: 'article',
      title,
      description: paper.summary,
      url: PAPER_PATH,
      publishedTime: PAPER_DATE,
      authors: [paper.author],
    },
    twitter: {
      card: 'summary',
      title,
      description: paper.summary,
    },
  };
}

export default function BitcoinTreasuryWhitePaper() {
  const paper = getPaper();

  return (
    <main className="mx-auto max-w-[960px] px-0 py-8 sm:px-4 sm:py-12 text-[var(--text-secondary)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(articleJsonLd()) }} />
      <ResearchNote
        title={paper.title}
        dek={paper.dek}
        metaLine={paper.metaLine}
        pdfHref={PDF_HREF}
        pdfFile={PDF_FILE}
        body={paper.body}
        toc={paper.toc}
      />
    </main>
  );
}
