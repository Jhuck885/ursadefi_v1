import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { notFound } from 'next/navigation';
import Markdown from '@/components/blog/Markdown';
import HeaderBanner from '@/components/blog/HeaderBanner';
import { AUTHOR, POSTS, articleJsonLd, getPost, ogImage, getPostBody, pdfPath } from '@/lib/blog/posts';
import { ldJson } from '@/lib/site-copy';

export const dynamicParams = false;

export function generateStaticParams() {
  return POSTS.map((p) => ({ slug: p.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = getPost((await params).slug);
  if (!post) return {};
  const url = `/blog/${post.slug}`;
  const image = ogImage(post.slug);
  return {
    title: { absolute: `${post.title} | UrsaDeFi` },
    description: post.summary,
    alternates: { canonical: url },
    authors: [{ name: AUTHOR.name, url: AUTHOR.url }],
    openGraph: {
      type: 'article',
      title: post.title,
      description: post.summary,
      url,
      publishedTime: post.date,
      authors: [AUTHOR.url],
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description: post.summary,
      creator: AUTHOR.handle,
      images: [{ url: image.url, alt: image.alt }],
    },
  };
}

export default async function BlogPost({ params }: Props) {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post) notFound();
  const pdf = pdfPath(post.slug);
  return (
    <main className="mx-auto max-w-[728px] px-4 pb-24 pt-12 text-[var(--text-2)] min-[601px]:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(articleJsonLd(post.slug)) }} />
      <p className="mb-6 text-sm font-medium">
        <Link href="/blog" className="inline-flex items-center gap-1.5 rounded-[var(--r-sm)] text-[var(--text-2)] transition-colors hover:text-[var(--text)]">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Blog
        </Link>
      </p>
      <article>
        <HeaderBanner name={post.slug} title={post.title} />
        <h1 className="mb-3 text-[32px] font-semibold leading-9 tracking-[-0.022em] text-[var(--text)] min-[601px]:text-[40px] min-[601px]:leading-[46px]">{post.title}</h1>
        <p className="mb-4 text-[17px] leading-7 text-[var(--text-2)] min-[601px]:text-[19px] min-[601px]:leading-[30px]">{post.summary}</p>
        <p className="mb-6 text-sm text-[var(--text-3)]">
          By {AUTHOR.name} (
          <a href={AUTHOR.url} target="_blank" rel="noopener noreferrer" className="ui-link">
            {AUTHOR.handle}
          </a>
          ) · <time dateTime={post.date} className="tabular-nums">{post.date}</time>
        </p>
        <p className="mb-10 flex flex-wrap gap-3">
          <a href={pdf} target="_blank" rel="noopener" className="btn btn-sm btn-secondary">
            Download PDF
          </a>
          <a href={pdf} download={`${post.slug}.pdf`} className="btn btn-sm btn-ghost">
            Save PDF file
          </a>
        </p>
        <Markdown blocks={getPostBody(post.slug)} />
      </article>
      <p className="mt-12 text-sm">
        <Link href="/blog" className="ui-link">Back to all posts</Link>
      </p>
    </main>
  );
}
