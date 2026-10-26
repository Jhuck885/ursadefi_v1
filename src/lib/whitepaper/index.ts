import fs from 'node:fs';
import path from 'node:path';
import { inlineText, parseMarkdown, type Block } from '@/lib/blog/markdown';

/** The x402 white paper, rendered from VERT's rev5 web Markdown (content/whitepaper), verbatim. */
export const WHITEPAPER = {
  slug: 'x402-agent-payments-on-xrpl',
  published: '2026-10-10',
  revision: 'rev5',
  pdf: '/whitepaper/x402-agent-payments-on-xrpl.pdf',
  pdfPages: 11,
  pdfBytes: 1_546_557,
} as const;

export type TocItem = { id: string; text: string; level: 2 | 3 };

export type Whitepaper = {
  title: string;
  subtitle: string;
  byline: string;
  body: Block[];
  toc: TocItem[];
};

/** "5.1 Two phases" → "5-1-two-phases". */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** "1.5 MB" from a byte count (decimal megabytes, one decimal place). */
export function formatMB(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export function readWhitepaperMarkdown(): string {
  return fs.readFileSync(path.join(process.cwd(), 'content', 'whitepaper', `${WHITEPAPER.slug}.md`), 'utf8');
}

/**
 * Splits the paper into the page header (title, subtitle, byline) and body. The logo lockup is
 * dropped because the site header already shows the mark; image paths point at /whitepaper/assets.
 */
export function getWhitepaper(md: string = readWhitepaperMarkdown()): Whitepaper {
  const blocks = parseMarkdown(md);
  const h1 = blocks.findIndex((b) => b.t === 'h' && b.level === 1);
  if (h1 < 0) throw new Error('white paper has no title');
  const title = inlineText((blocks[h1] as Extract<Block, { t: 'h' }>).c);
  const sub = blocks[h1 + 1];
  const by = blocks[h1 + 2];
  if (sub?.t !== 'p' || by?.t !== 'p') throw new Error('white paper is missing its subtitle or byline');
  const body = blocks
    .filter((b, i) => i > h1 + 2 && !(b.t === 'img' && /ursadefi-logo-lockup/.test(b.src)))
    .map((b) => (b.t === 'img' && b.src.startsWith('assets/') ? { ...b, src: `/whitepaper/${b.src}` } : b));
  const toc: TocItem[] = body
    .filter((b): b is Extract<Block, { t: 'h' }> => b.t === 'h' && (b.level === 2 || b.level === 3))
    .map((b) => {
      const text = inlineText(b.c);
      return { id: slugify(text), text, level: b.level as 2 | 3 };
    });
  return { title, subtitle: inlineText(sub.c), byline: inlineText(by.c), body, toc };
}
