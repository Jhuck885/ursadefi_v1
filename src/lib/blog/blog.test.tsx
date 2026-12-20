import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import BlogIndex, { metadata as indexMeta } from '@/app/blog/page';
import BlogPost, { generateMetadata } from '@/app/blog/[slug]/page';
import sitemap from '@/app/sitemap';
import { siteJsonLd } from '@/lib/site-copy';
import { PLATFORM_FEE_PERCENT_LABEL } from '@/lib/constants';
import { POSTS, getPostBody, readPostMarkdown, articleJsonLd } from './posts';
import { getPaper, PAPER_PATH } from '@/lib/whitepaper/bitcoin-treasury';
import {
  getPaper as getAgenticPaper,
  PAPER_PATH as AGENTIC_PAPER_PATH,
} from '@/lib/whitepaper/agentic-transactions';
import {
  getPaper as getSentimentPaper,
  PAPER_PATH as SENTIMENT_PAPER_PATH,
} from '@/lib/whitepaper/btc-sentiment-index';
import Markdown from '@/components/blog/Markdown';
import { parseInline, parseMarkdown, safeHref } from './markdown';
import registry from '../../../content/blog/charts_registry.json';

describe('blog', () => {
  it('index lists both posts and the white papers, with the BTC sentiment paper first', () => {
    const html = renderToStaticMarkup(BlogIndex());
    const paper = getPaper();
    const agentic = getAgenticPaper();
    const sentiment = getSentimentPaper();
    expect(POSTS).toHaveLength(2);
    for (const p of POSTS) {
      expect(html).toContain(`href="/blog/${p.slug}"`);
      expect(html).toContain(p.summary);
    }
    expect(html).toContain(`href="${PAPER_PATH}"`);
    expect(html).toContain(paper.title);
    expect(html).toContain(paper.summary.replace(/'/g, '&#x27;'));
    expect(html).toContain(`dateTime="${paper.date}"`);
    expect(html).toContain(`href="${AGENTIC_PAPER_PATH}"`);
    expect(html).toContain(agentic.title);
    expect(html).toContain(agentic.summary.replace(/'/g, '&#x27;'));
    expect(html).toContain(`dateTime="${agentic.date}"`);
    expect(html).toContain(`href="${SENTIMENT_PAPER_PATH}"`);
    expect(html).toContain(sentiment.title);
    expect(html).toContain(sentiment.summary.replace(/&/g, '&amp;').replace(/'/g, '&#x27;'));
    expect(html).toContain(`dateTime="${sentiment.date}"`);
    expect(html.match(/<li /g)).toHaveLength(5);
    const firstHref = html.match(/data-testid="post-list"[\s\S]*?<a\b[^>]*href="([^"]+)"/)?.[1];
    expect(firstHref).toBe(SENTIMENT_PAPER_PATH);
  });

  it.each(POSTS.map((p) => p.slug))('post %s has the PDF link, byline and no placeholders', async (slug) => {
    const html = renderToStaticMarkup(await BlogPost({ params: Promise.resolve({ slug }) }));
    expect(html).toContain(`href="/blog/${slug}.pdf"`);
    expect(html).toContain('Download PDF');
    expect(html).toContain(`download="${slug}.pdf"`);
    expect(html).toContain('href="https://x.com/UrsaDeFi"');
    expect(html).toContain('"@type":"Article"');
    expect(html).not.toContain('{{');
    expect(readPostMarkdown(slug)).not.toContain('{{');
    expect(fs.existsSync(path.join(process.cwd(), 'public', 'blog', `${slug}.pdf`))).toBe(true);
    expect(articleJsonLd(slug).author.url).toBe('https://x.com/UrsaDeFi');
  });

  it('post 1 rev5: Exhibit 6 is the money-flow chart and section 4 says the owner nets the service amount', () => {
    const md = readPostMarkdown('getting-paid-in-stablecoins');
    expect(md).toContain(`**Exhibit 6. Your client pays you the service amount plus ${PLATFORM_FEE_PERCENT_LABEL}; you then send the ${PLATFORM_FEE_PERCENT_LABEL} fee to Ursa Invoice and net the service amount**`);
    expect(md).toContain('(assets/p1_fee_rev5.png)');
    expect(md).not.toContain('p1_fee.png');
    expect(md).toContain(`you then send the ${PLATFORM_FEE_PERCENT_LABEL} fee to Ursa Invoice as a separate XRPL payment signed in Xaman, in RLUSD by default, and net the service amount`);
    const img = getPostBody('getting-paid-in-stablecoins').find((b) => b.t === 'img' && b.src.endsWith('p1_fee_rev5.png'));
    expect(img).toBeTruthy();
    expect((registry as Record<string, { alt: string }>)['p1_fee.png']).toBeUndefined();
  });

  it('charts use alt text from charts_registry.json and exist in public/', () => {
    const reg = registry as Record<string, { alt: string }>;
    let n = 0;
    for (const p of POSTS) {
      for (const b of getPostBody(p.slug)) {
        if (b.t !== 'img') continue;
        const file = b.src.split('/').pop()!;
        expect(b.alt).toBe(reg[file].alt);
        expect(fs.existsSync(path.join(process.cwd(), 'public', b.src))).toBe(true);
        n++;
      }
    }
    expect(n).toBe(4);
  });

  it('never passes raw HTML or unsafe links through', () => {
    expect(parseMarkdown('<script>alert(1)</script>')).toEqual([
      { t: 'p', c: [{ t: 'text', v: '<script>alert(1)</script>' }] },
    ]);
    expect(parseInline('[x](javascript:alert(1))').some((n) => n.t === 'link')).toBe(false);
  });

  it('sitemap and Organization JSON-LD include the blog and X profile', () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls).toContain('https://www.ursadefi.com/blog');
    expect(urls).toContain('https://www.ursadefi.com/btc-sentiment');
    expect(urls).toContain(`https://www.ursadefi.com${SENTIMENT_PAPER_PATH}`);
    expect(urls).toContain(`https://www.ursadefi.com${AGENTIC_PAPER_PATH}`);
    for (const p of POSTS) expect(urls).toContain(`https://www.ursadefi.com/blog/${p.slug}`);
    const org = siteJsonLd()['@graph'].find((g: { '@type': string }) => g['@type'] === 'Organization') as { sameAs?: string[] };
    expect(org.sameAs).toEqual(['https://x.com/UrsaDeFi']);
  });

  it.each(['//evil.com', '//evil.com/x', '/\\evil.com', '\\\\evil.com', '/\\/evil.com', ' //evil.com', 'https:\\\\evil.com'])(
    'safeHref rejects off-site form %s and renders it as text',
    (href) => {
      expect(safeHref(href)).toBeNull();
      const nodes = parseInline(`[x](${href.trim()})`);
      expect(nodes.some((n) => n.t === 'link')).toBe(false);
    },
  );

  it('safeHref still allows https, site paths and anchors', () => {
    expect(safeHref('https://x.com/UrsaDeFi')).toBe('https://x.com/UrsaDeFi');
    expect(safeHref('/blog')).toBe('/blog');
    expect(safeHref('#sources')).toBe('#sources');
  });

  const hasPdftotext = (() => {
    try {
      execFileSync('pdftotext', ['-v'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  })();

  it.skipIf(!hasPdftotext).each(POSTS.map((p) => p.slug))('PDF %s has no {{ placeholders and shows @UrsaDeFi', (slug) => {
    const pdf = path.join(process.cwd(), 'public', 'blog', `${slug}.pdf`);
    const text = execFileSync('pdftotext', [pdf, '-'], { encoding: 'utf8' });
    expect(text.length).toBeGreaterThan(1000);
    expect(text).not.toContain('{{');
    expect(text).toContain('@UrsaDeFi');
  });

  it.each(POSTS.map((p) => p.slug))('post %s sets absolute 1200x630 og:image, alt and summary_large_image', async (slug) => {
    const m = await generateMetadata({ params: Promise.resolve({ slug }) });
    const og = (m.openGraph as { images: { url: string; width: number; height: number; alt: string }[] }).images[0];
    expect(og.url).toBe(`https://www.ursadefi.com/blog/og/${slug}.png`);
    expect([og.width, og.height]).toEqual([1200, 630]);
    expect(og.alt.length).toBeGreaterThan(10);
    const tw = m.twitter as { card: string; images: { url: string }[] };
    expect(tw.card).toBe('summary_large_image');
    expect(tw.images[0].url).toBe(og.url);
    const png = fs.readFileSync(path.join(process.cwd(), 'public', 'blog', 'og', `${slug}.png`));
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });

  it('/blog sets absolute og:image and twitter:image with alt', () => {
    const og = (indexMeta.openGraph as { images: { url: string; alt: string }[] }).images[0];
    expect(og.url).toBe('https://www.ursadefi.com/blog/og/blog.png');
    expect(og.alt).toBeTruthy();
    const tw = indexMeta.twitter as { card: string; images: { url: string }[] };
    expect(tw.card).toBe('summary_large_image');
    expect(tw.images[0].url).toBe(og.url);
    expect(fs.existsSync(path.join(process.cwd(), 'public', 'blog', 'og', 'blog.png'))).toBe(true);
  });

  it.each([...POSTS.map((p) => [p.slug, p.slug, p.title]), ['index', 'blog-index', 'Ursa Invoice Blog']])(
    '%s shows light and dark header banners with the title as alt',
    async (slug, name, title) => {
      const el = slug === 'index' ? BlogIndex() : await BlogPost({ params: Promise.resolve({ slug }) });
      const html = renderToStaticMarkup(el);
      for (const mode of ['light', 'dark']) {
        const src = `/blog/header/${name}-${mode}.webp`;
        expect(html).toContain(`src="${src}"`);
        const buf = fs.readFileSync(path.join(process.cwd(), 'public', src));
        expect(buf.subarray(8, 12).toString()).toBe('WEBP');
        expect(buf.length).toBeLessThan(120_000);
      }
      expect(html).toMatch(/dark:hidden/);
      expect(html).toMatch(/hidden dark:block/);
      expect(html).toContain(`alt="${title.replace(/'/g, '&#x27;')}"`);
    },
  );

  it('OG cards are 1200x630 PNGs', () => {
    for (const n of [...POSTS.map((p) => p.slug), 'blog']) {
      const png = fs.readFileSync(path.join(process.cwd(), 'public', 'blog', 'og', `${n}.png`));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    }
  });

  it('parses inline code, escapes its content, and leaves an unclosed backtick as text', () => {
    expect(parseInline('Let `B` be collateral and `s = 0.995` the spread.')).toEqual([
      { t: 'text', v: 'Let ' },
      { t: 'code', v: 'B' },
      { t: 'text', v: ' be collateral and ' },
      { t: 'code', v: 's = 0.995' },
      { t: 'text', v: ' the spread.' },
    ]);
    const html = renderToStaticMarkup(
      <Markdown blocks={parseMarkdown('Use `<script>` and `0.375 × D` in the example.')} />,
    );
    expect(html).toContain('<code>&lt;script&gt;</code>');
    expect(html).toContain('<code>0.375 × D</code>');
    expect(html).not.toContain('<script>');
    const loose = parseInline('unclosed `B and more');
    expect(loose).toEqual([{ t: 'text', v: 'unclosed `B and more' }]);
    expect(renderToStaticMarkup(<Markdown blocks={parseMarkdown('unclosed `B and more')} />)).toContain('unclosed `B and more');
    expect(renderToStaticMarkup(<Markdown blocks={parseMarkdown('unclosed `B and more')} />)).not.toContain('<code>');
  });

  it('renders the existing blog posts byte-identically when they have no backticks', async () => {
    const expected: Record<string, { page: string; body: string; ast: string }> = {
      'getting-paid-in-stablecoins': {
        page: '6244babec60c38590e77fd99305616a2b7269b8444d9ec8b1b35ea275c352abd',
        body: '7c3a845476b409251d2ed809047799ea5845f422917cc79b620d99399e37e141',
        ast: '2ac74a744192e7808e1e3b9707cc41913e700a3a25a64e75d2f4b220daace16e',
      },
      'exchange-vs-wallet-payments-on-xrpl': {
        page: '5097179e33b204ec7c6c50106f77c2c3ee63a2c1af18d8ee1f86093b6b9b8cf9',
        body: '35eb5b72c8880563251e75af74987a3933c9824a69a5858cb5341f0ce5d42f78',
        ast: '4b76184fe80a41e842761505587c283d7d0492aa6250660603bae0164b39b258',
      },
    };
    const sha = (s: string) => createHash('sha256').update(s).digest('hex');
    for (const p of POSTS) {
      const md = readPostMarkdown(p.slug);
      expect(md).not.toContain('`');
      const page = renderToStaticMarkup(await BlogPost({ params: Promise.resolve({ slug: p.slug }) }));
      const body = renderToStaticMarkup(<Markdown blocks={getPostBody(p.slug)} />);
      const ast = JSON.stringify(parseMarkdown(md));
      expect(sha(page)).toBe(expected[p.slug].page);
      expect(sha(body)).toBe(expected[p.slug].body);
      expect(sha(ast)).toBe(expected[p.slug].ast);
    }
  });
});
