import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Download } from 'lucide-react';
import Markdown from '@/components/blog/Markdown';
import WhitepaperToc from '@/components/whitepaper/WhitepaperToc';
import { WHITEPAPER, formatMB, getWhitepaper, slugify } from '@/lib/whitepaper';

const wp = getWhitepaper();

export const metadata: Metadata = {
  title: { absolute: `${wp.title} | UrsaDeFi` },
  description: wp.subtitle,
  alternates: { canonical: '/whitepaper' },
  openGraph: { title: wp.title, description: wp.subtitle, url: '/whitepaper', type: 'article' },
  twitter: { card: 'summary', title: wp.title, description: wp.subtitle },
};

export const dynamic = 'force-static';

const PDF_META = `PDF · ${WHITEPAPER.pdfPages} pages · ${formatMB(WHITEPAPER.pdfBytes)}`;
const PDF_NAME = `${WHITEPAPER.slug}.pdf`;
const railHeading = 'mb-3 text-xs font-semibold uppercase leading-4 tracking-[.06em] text-[var(--text-3)]';
const railCard = 'rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] p-4';

export default function WhitepaperPage() {
  return (
    <main className="mx-auto grid max-w-[1280px] grid-cols-[minmax(0,680px)] justify-center px-4 pb-16 pt-8 min-[1101px]:grid-cols-[220px_minmax(0,680px)_260px] min-[1101px]:gap-12 min-[1101px]:px-6 min-[1101px]:pb-24 min-[1101px]:pt-12">
      <div className="hidden min-[1101px]:block">
        <WhitepaperToc items={wp.toc} />
      </div>

      <article className="min-w-0">
        <Link
          href="/blog"
          className="inline-flex items-center gap-1.5 rounded-[var(--r-sm)] text-sm font-medium text-[var(--text-2)] transition-colors hover:text-[var(--text)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Blog
        </Link>
        <p className="ui-eyebrow mt-6">White paper</p>
        <h1 className="mt-3 text-[28px] font-semibold leading-[34px] tracking-[-0.022em] text-[var(--text)] min-[1101px]:text-[36px] min-[1101px]:leading-[42px]">
          {wp.title}
        </h1>
        <p className="ui-lede mt-3">{wp.subtitle}</p>
        <p className="mt-4 text-[13px] leading-5 text-[var(--text-3)]">
          {wp.byline} · <time dateTime={WHITEPAPER.published} className="tabular-nums">{WHITEPAPER.published}</time> · {WHITEPAPER.revision}
        </p>
        <p className="mt-3">
          <span className="badge badge-draft inline-block !font-semibold">Draft for review</span>
        </p>

        <div className="mt-6 min-[1101px]:hidden">
          <a href={WHITEPAPER.pdf} download={PDF_NAME} className="btn btn-primary w-full">
            <Download className="h-4 w-4" aria-hidden="true" />
            Download PDF
          </a>
          <p className="mt-2 text-center text-[13px] leading-5 text-[var(--text-3)]">{PDF_META}</p>
          <details className="mt-6 rounded-[var(--r-md)] border border-[var(--border)] px-4 py-3">
            <summary className="cursor-pointer text-[15px] font-semibold leading-6 text-[var(--text)]">Contents</summary>
            <ol className="mt-2">
              {wp.toc.map((i) => (
                <li key={i.id}>
                  <a
                    href={`#${i.id}`}
                    className={`block border-t border-[var(--border)] py-2 text-[15px] leading-6 text-[var(--text-2)] hover:text-[var(--text)] ${i.level === 3 ? 'pl-4' : ''}`}
                  >
                    {i.text}
                  </a>
                </li>
              ))}
            </ol>
          </details>
        </div>

        <div className="mt-6">
          <Markdown blocks={wp.body} headingId={slugify} className="text-[var(--text)]" />
        </div>
      </article>

      <aside className="hidden min-[1101px]:block" aria-label="About this paper">
        <div className="sticky top-[84px] flex flex-col gap-4">
          <section className={railCard}>
            <h2 className={railHeading}>PDF</h2>
            <a href={WHITEPAPER.pdf} download={PDF_NAME} className="btn btn-primary w-full">
              <Download className="h-4 w-4" aria-hidden="true" />
              Download PDF
            </a>
            <p className="mt-2 text-[13px] leading-5 text-[var(--text-3)]">{PDF_META}</p>
          </section>
          <section className={railCard}>
            <h2 className={railHeading}>Details</h2>
            <dl>
              <dt className="text-[13px] leading-5 text-[var(--text-3)]">Date</dt>
              <dd className="mb-3 text-sm leading-5 tabular-nums text-[var(--text)]">
                <time dateTime={WHITEPAPER.published}>{WHITEPAPER.published}</time> · {WHITEPAPER.revision}
              </dd>
              <dt className="text-[13px] leading-5 text-[var(--text-3)]">Author</dt>
              <dd className="mb-3 text-sm leading-5 text-[var(--text)]">{wp.byline.replace(/^By\s+/, '')}</dd>
              <dt className="text-[13px] leading-5 text-[var(--text-3)]">Status</dt>
              <dd className="mb-3 text-sm leading-5 text-[var(--text)]">Draft for review, not yet published</dd>
              <dt className="text-[13px] leading-5 text-[var(--text-3)]">Blog post</dt>
              <dd className="text-sm leading-5 text-[var(--text-2)]">Not on the blog yet</dd>
            </dl>
          </section>
        </div>
      </aside>
    </main>
  );
}
