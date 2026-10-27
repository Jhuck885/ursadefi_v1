import type { Metadata } from 'next';
import Link from 'next/link';
import HeaderBanner from '@/components/blog/HeaderBanner';
import { BLOG_OG_IMAGE, POSTS } from '@/lib/blog/posts';

const TITLE = 'Ursa Invoice Blog: stablecoin and XRPL payments for small businesses';
const DESCRIPTION =
  'Plain, sourced posts on getting paid in RLUSD and USDC on the XRP Ledger, destination tags and invoicing with Ursa Invoice.';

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
    <main className="max-w-3xl mx-auto px-4 py-12 text-[var(--text-secondary)]">
      <HeaderBanner name="blog-index" title="Ursa Invoice Blog" />
      <h1 className="text-4xl font-bold tracking-tight text-[var(--text-primary)] mb-8">Blog</h1>
      <ul className="space-y-8" data-testid="post-list">
        {POSTS.map((p) => (
          <li key={p.slug} className="border-b border-[var(--border-color)] pb-8">
            <time dateTime={p.date} className="text-sm">{p.date}</time>
            <h2 className="text-2xl font-semibold text-[var(--text-primary)] mt-1 mb-2">
              <Link href={`/blog/${p.slug}`} className="hover:underline">{p.title}</Link>
            </h2>
            <p className="leading-relaxed">{p.summary}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
