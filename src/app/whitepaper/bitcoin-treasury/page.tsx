import type { Metadata } from 'next';
import Markdown from '@/components/blog/Markdown';
import {
  PAPER_DATE,
  PAPER_PATH,
  PAPER_PUBLISHER,
  PDF_FILE,
  PDF_HREF,
  articleJsonLd,
  getPaper,
  isTocBlock,
  type TocItem,
} from '@/lib/whitepaper/bitcoin-treasury';
import { ldJson } from '@/lib/site-copy';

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

function Contents({ items }: { items: TocItem[] }) {
  return (
    <nav aria-label="Contents" className="my-6">
      <ol className="list-none pl-0 space-y-1">
        {items.map((item) => (
          <li key={item.id} className={item.level >= 3 ? 'pl-6' : ''}>
            <a href={`#${item.id}`} className="underline break-words text-[var(--brand-primary)]">
              {item.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export default function BitcoinTreasuryWhitePaper() {
  const paper = getPaper();
  const tocAt = paper.body.findIndex(isTocBlock);
  const before = tocAt === -1 ? paper.body : paper.body.slice(0, tocAt);
  const after = tocAt === -1 ? [] : paper.body.slice(tocAt + 1);

  return (
    <main className="max-w-3xl mx-auto px-4 py-12 text-[var(--text-secondary)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(articleJsonLd()) }} />
      <article className="rounded-2xl bg-[var(--bg-primary)] px-5 py-8 sm:px-8 sm:py-10">
        <h1 className="text-4xl font-bold tracking-tight text-[var(--text-primary)] mb-3">{paper.title}</h1>
        {paper.metaLine ? (
          <p className="text-sm text-[var(--text-muted)] mb-4">{paper.metaLine}</p>
        ) : null}
        <p className="text-lg italic mb-6">{paper.summary}</p>
        <p className="mb-8 text-sm">
          <a
            href={PDF_HREF}
            download={PDF_FILE}
            className="inline-block px-4 py-2 rounded-xl border border-[var(--border-color)] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
          >
            Download PDF
          </a>
        </p>
        <Markdown blocks={before} />
        {tocAt !== -1 ? <Contents items={paper.toc} /> : null}
        <Markdown blocks={after} />
      </article>
    </main>
  );
}
