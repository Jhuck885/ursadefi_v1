import type { Metadata } from 'next';
import Link from 'next/link';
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
    title: { absolute: `${post.title} | Ursa Invoice` },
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
    <main className="max-w-3xl mx-auto px-4 py-12 text-[var(--text-secondary)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(articleJsonLd(post.slug)) }} />
      <p className="text-sm mb-6">
        <Link href="/blog" className="underline">Blog</Link>
      </p>
      <article>
        <HeaderBanner name={post.slug} title={post.title} />
        <h1 className="text-4xl font-bold tracking-tight text-[var(--text-primary)] mb-3">{post.title}</h1>
        <p className="text-lg italic mb-4">{post.summary}</p>
        <p className="text-sm mb-6">
          By {AUTHOR.name} (
          <a href={AUTHOR.url} target="_blank" rel="noopener noreferrer" className="underline text-[var(--brand-primary)]">
            {AUTHOR.handle}
          </a>
          ) · <time dateTime={post.date}>{post.date}</time>
        </p>
        <p className="flex flex-wrap gap-3 mb-8 text-sm">
          <a href={pdf} target="_blank" rel="noopener" className="px-4 py-2 rounded-xl border border-[var(--border-color)] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]">
            Download PDF
          </a>
          <a href={pdf} download={`${post.slug}.pdf`} className="px-4 py-2 underline">
            Save PDF file
          </a>
        </p>
        <Markdown blocks={getPostBody(post.slug)} />
      </article>
      <p className="mt-12 text-sm">
        <Link href="/blog" className="underline">Back to all posts</Link>
      </p>
    </main>
  );
}
