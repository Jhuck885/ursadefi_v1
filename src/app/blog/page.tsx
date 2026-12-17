import type { Metadata } from 'next';
import Link from 'next/link';
import HeaderBanner from '@/components/blog/HeaderBanner';
import { BLOG_OG_IMAGE, POSTS } from '@/lib/blog/posts';
import { getPaper, PAPER_PATH } from '@/lib/whitepaper/bitcoin-treasury';
import {
  getPaper as getAgenticPaper,
  PAPER_PATH as AGENTIC_PAPER_PATH,
} from '@/lib/whitepaper/agentic-transactions';
import {
  getPaper as getSentimentPaper,
  PAPER_PATH as SENTIMENT_PAPER_PATH,
} from '@/lib/whitepaper/btc-sentiment-index';

const TITLE = 'Ursa Invoice Blog: stablecoin and XRPL payments for small businesses';
const DESCRIPTION =
  'Plain, sourced posts on getting paid in RLUSD on the XRP Ledger, destination tags and invoicing with Ursa Invoice.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/blog' },
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/blog', images: [BLOG_OG_IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [{ url: BLOG_OG_IMAGE.url, alt: BLOG_OG_IMAGE.alt }] },
};

export const dynamic = 'force-static';

function indexItems() {
  const paper = getPaper();
  const agentic = getAgenticPaper();
  const sentiment = getSentimentPaper();
  return [
    { href: SENTIMENT_PAPER_PATH, title: sentiment.title, date: sentiment.date, summary: sentiment.summary },
    { href: AGENTIC_PAPER_PATH, title: agentic.title, date: agentic.date, summary: agentic.summary },
    { href: PAPER_PATH, title: paper.title, date: paper.date, summary: paper.summary },
    ...POSTS.map((p) => ({ href: `/blog/${p.slug}`, title: p.title, date: p.date, summary: p.summary })),
  ].sort((a, b) => b.date.localeCompare(a.date));
}

export default function BlogIndex() {
  return (
    <main className="max-w-3xl mx-auto px-4 py-12 text-[var(--text-secondary)]">
      <HeaderBanner name="blog-index" title="Ursa Invoice Blog" />
      <h1 className="text-4xl font-bold tracking-tight text-[var(--text-primary)] mb-4">Blog</h1>
      <p className="mb-8 text-sm">
        Explore our live experimental dashboard:{' '}
        <Link href="/btc-sentiment" className="text-[var(--brand-primary)] underline font-medium">
          UrsaDeFi Bitcoin Fear &amp; Greed Index (/btc-sentiment)
        </Link>
      </p>
      <ul className="space-y-8" data-testid="post-list">
        {indexItems().map((p) => (
          <li key={p.href} className="border-b border-[var(--border-color)] pb-8">
            <time dateTime={p.date} className="text-sm">{p.date}</time>
            <h2 className="text-2xl font-semibold text-[var(--text-primary)] mt-1 mb-2">
              <Link href={p.href} className="hover:underline">{p.title}</Link>
            </h2>
            <p className="leading-relaxed">{p.summary}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
