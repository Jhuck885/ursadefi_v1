import type { Metadata } from 'next';
import Link from 'next/link';
import HeaderBanner from '@/components/blog/HeaderBanner';
import { BLOG_OG_IMAGE, POSTS } from '@/lib/blog/posts';

const TITLE = 'UrsaDeFi Blog: stablecoin and XRPL payments for small businesses';
const DESCRIPTION =
  'Plain, sourced posts on getting paid in RLUSD and USDC on the XRP Ledger, destination tags and invoicing with UrsaDeFi.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/blog' },
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/blog', images: [BLOG_OG_IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [{ url: BLOG_OG_IMAGE.url, alt: BLOG_OG_IMAGE.alt }] },
};

export const dynamic = 'force-static';

export default function BlogIndex() {
  return (
    <main className="mx-auto max-w-[768px] px-4 pb-24 pt-12 text-[var(--text-2)] min-[601px]:px-6">
      <HeaderBanner name="blog-index" title="UrsaDeFi Blog" />
      <h1 className="ui-h2 mb-6 mt-12">Blog</h1>
      <ul className="space-y-4" data-testid="post-list">
        {POSTS.map((p) => (
          <li key={p.slug} className="rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] px-6 py-5 transition-colors hover:border-[var(--border-strong)]">
            <time dateTime={p.date} className="font-mono text-[13px] font-medium leading-5 text-[var(--text-3)]">{p.date}</time>
            <h2 className="mb-2 mt-1 text-[22px] font-semibold leading-[30px] tracking-[-0.016em] text-[var(--text)]">
              <Link href={`/blog/${p.slug}`} className="rounded-[var(--r-sm)] transition-colors hover:text-[var(--accent)]">{p.title}</Link>
            </h2>
            <p className="text-[15px] leading-6">{p.summary}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
