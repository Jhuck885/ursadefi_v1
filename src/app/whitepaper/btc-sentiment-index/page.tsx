import type { Metadata } from 'next';
import Link from 'next/link';
import ResearchNote from '@/components/whitepaper/ResearchNote';
import {
  PAPER_DATE,
  PAPER_PATH,
  PAPER_PUBLISHER,
  PDF_FILE,
  PDF_HREF,
  articleJsonLd,
  getPaper,
} from '@/lib/whitepaper/btc-sentiment-index';
import { ldJson } from '@/lib/site-copy';
import '../research-note.css';

export const dynamic = 'force-static';

export function generateMetadata(): Metadata {
  const paper = getPaper();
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

export default function BtcSentimentWhitePaper() {
  const paper = getPaper();

  return (
    <main className="mx-auto max-w-[960px] px-0 py-8 sm:px-4 sm:py-12 text-[var(--text-secondary)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(articleJsonLd()) }} />
      <div className="max-w-[720px] mx-auto px-4 sm:px-0 mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link href="/blog" className="underline hover:text-[var(--text-primary)]">
          ← All blog &amp; research releases
        </Link>
        <Link
          href="/btc-sentiment"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--brand-primary)] font-medium hover:border-[var(--brand-primary)] transition"
        >
          Live Fear &amp; Greed Index →
        </Link>
      </div>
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
