import fs from 'node:fs';
import path from 'node:path';
import registry from '../../../content/blog/charts_registry.json';
import { parseMarkdown, type Block } from './markdown';
import { SITE_URL, X_PROFILE_URL } from '../site-copy';

export const AUTHOR = { name: 'VERT', handle: '@UrsaDeFi', url: X_PROFILE_URL } as const;

export type PostMeta = {
  slug: string;
  title: string;
  date: string; // YYYY-MM-DD
  summary: string;
};

export const POSTS: PostMeta[] = [
  {
    slug: 'getting-paid-in-stablecoins',
    title: 'Getting Paid in Stablecoins: What Small Businesses Should Know',
    date: '2026-10-10',
    summary:
      'How RLUSD and USDC are backed, how they settle on the XRP Ledger, and how UrsaDeFi invoices use them',
  },
  {
    slug: 'exchange-vs-wallet-payments-on-xrpl',
    title: 'Exchange vs Wallet Payments on XRPL: Why Destination Tags Matter',
    date: '2026-10-10',
    summary:
      'How shared exchange accounts tell customers apart, what a missing tag costs, and how UrsaDeFi invoices handle both payment paths',
  },
];

export const pdfPath = (slug: string) => `/blog/${slug}.pdf`;
export const getPost = (slug: string) => POSTS.find((p) => p.slug === slug);

const charts = registry as Record<string, { alt: string }>;

export function readPostMarkdown(slug: string): string {
  return fs.readFileSync(path.join(process.cwd(), 'content', 'blog', `${slug}.md`), 'utf8');
}

/**
 * Body blocks for a post page: drops the H1, subtitle and byline (the page renders those itself),
 * points images at /blog/assets/ and takes chart alt text from charts_registry.json.
 */
export function getPostBody(slug: string): Block[] {
  const blocks = parseMarkdown(readPostMarkdown(slug));
  const h1 = blocks.findIndex((b) => b.t === 'h' && b.level === 1);
  const body = blocks.filter((b, i) => {
    if (i === h1) return false;
    if (b.t === 'img' && /ursadefi-logo-lockup/.test(b.src)) return false; // page shows site logo already
    if (b.t === 'p' && i > h1 && i <= h1 + 2) return false; // subtitle + byline
    return true;
  });
  return body.map((b) => {
    if (b.t !== 'img') return b;
    const file = b.src.split('/').pop() ?? '';
    return { ...b, src: `/blog/assets/${file}`, alt: charts[file]?.alt ?? b.alt };
  });
}

export function articleJsonLd(slug: string) {
  const post = getPost(slug)!;
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.summary,
    datePublished: post.date,
    dateModified: post.date,
    mainEntityOfPage: `${SITE_URL}/blog/${post.slug}`,
    url: `${SITE_URL}/blog/${post.slug}`,
    image: `${SITE_URL}/blog/og/${post.slug}.png`,
    author: { '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url },
    publisher: { '@id': `${SITE_URL}/#organization` },
  };
}


/** 1200x630 share card per post (public/blog/og/<slug>.png), absolute for X and Open Graph. */
export const ogImage = (slug: string) => {
  const post = getPost(slug)!;
  return {
    url: `${SITE_URL}/blog/og/${slug}.png`,
    width: 1200,
    height: 630,
    alt: `${post.title}: UrsaDeFi blog post card with the UrsaDeFi logo and the post's first chart`,
  };
};

export const BLOG_OG_IMAGE = {
  url: `${SITE_URL}/blog/assets/ursadefi-logo-lockup.png`,
  width: 978,
  height: 946,
  alt: 'UrsaDeFi logo: white bear constellation mark with the UrsaDeFi wordmark on black',
};
