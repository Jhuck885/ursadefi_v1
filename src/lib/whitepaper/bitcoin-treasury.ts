import fs from 'node:fs';
import path from 'node:path';
import { headingId, inlineText, parseMarkdown, type Block, type Inline } from '@/lib/blog/markdown';
import { SITE_URL } from '@/lib/site-copy';

export const PAPER_SLUG = 'bitcoin-treasury';
export const PAPER_PATH = `/whitepaper/${PAPER_SLUG}`;
export const PAPER_DATE = '2026-11-18';
/** Page, metadata and JSON-LD author. The source-md byline is skipped and is not shown. */
export const PAPER_AUTHOR = 'VERT';
export const PAPER_PUBLISHER = 'Ursa Holdings';

/** Filename only. A later rev swaps this string plus the file under public/whitepaper/. */
export const PDF_FILE = 'Bitcoin-Treasury-White-Paper-2026-11-18-rev3.pdf';
export const PDF_HREF = `/whitepaper/${PDF_FILE}`;

export const PDF_SHA256 = 'e02d04eb110e4a68c425a3c1a86e776da50f7567d94a872dba9d9b6ee94b3b6e';
export const MD_SHA256 = '869afda870f5222a98100c0252ec468ca3053cf54a10e4ec6c42bd6c8e353cf9';
export const SUMMARY_SHA256 = 'd7379e855b53a4005e5a446e8c9206d11613adaf972459b02a87b5520cdbe33b';

export const MD_PATH = path.join(process.cwd(), 'content', 'whitepaper', 'bitcoin-treasury.md');
export const SUMMARY_PATH = path.join(process.cwd(), 'content', 'whitepaper', 'bitcoin-treasury.summary.txt');
export const PDF_PATH = path.join(
  process.cwd(),
  'public',
  'whitepaper',
  'Bitcoin-Treasury-White-Paper-2026-11-18-rev3.pdf',
);

export function readPaperMarkdown(): string {
  return fs.readFileSync(MD_PATH, 'utf8');
}

/** Verbatim page description and OG text. Trailing newline from the source file is trimmed. */
export function readPaperSummary(): string {
  return fs.readFileSync(SUMMARY_PATH, 'utf8').replace(/\s+$/, '');
}

export function isTocBlock(b: Block): boolean {
  return b.t === 'p' && b.c.length === 1 && b.c[0].t === 'text' && b.c[0].v.trim() === '[TOC]';
}

export type TocItem = { id: string; level: number; text: string; c: Inline[] };

function revisionLineFromMarkdown(md: string): string | undefined {
  const m = md.match(/^\*\*(White paper\.[^*]+)\*\*/m);
  return m?.[1]?.trim();
}

/** Designer S1: one muted meta line, e.g. "White paper · Rev 3 · Nov 18, 2026 · VERT". */
export function formatMetaLine(revisionLine: string, author: string): string {
  const m = revisionLine.match(/^White paper\.\s*Revision\s+(\d+)\.\s+(.+)\.$/);
  if (m) {
    const date = new Date(`${m[2]} UTC`);
    if (!Number.isNaN(date.getTime())) {
      const mon = date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
      return `White paper · Rev ${m[1]} · ${mon} ${date.getUTCDate()}, ${date.getUTCFullYear()} · ${author}`;
    }
  }
  return [revisionLine.replace(/\.$/, ''), author].filter(Boolean).join(' · ');
}

function isLiftedMetaBlock(b: Block): boolean {
  if (b.t !== 'p') return false;
  const t = inlineText(b.c).trim();
  return /^White paper\./i.test(t) || /^Author:/i.test(t);
}

export function getPaper() {
  // Source file is kept byte-for-byte. Split consecutive bold rows only at parse time,
  // lift revision into the meta line, and skip those two source lines in the body.
  const md = readPaperMarkdown().replace(/^(\*\*[^\n]+\*\*)\n(\*\*[^\n]+\*\*)/m, '$1\n\n$2');
  const blocks = parseMarkdown(md);
  const h1 = blocks.find((b) => b.t === 'h' && b.level === 1);
  const title = h1 && h1.t === 'h' ? inlineText(h1.c) : '';
  const revisionLine = revisionLineFromMarkdown(md);
  const body = blocks.filter((b) => !(b.t === 'h' && b.level === 1) && !isLiftedMetaBlock(b));
  const toc: TocItem[] = body
    .filter((b): b is Extract<Block, { t: 'h' }> => b.t === 'h' && b.level >= 2 && b.level <= 3)
    .map((b) => {
      const text = inlineText(b.c);
      return { id: headingId(b.c), level: b.level, text, c: b.c };
    })
    .filter((item) => !['contents', 'disclaimer'].includes(item.text.toLowerCase()));
  return {
    title,
    summary: readPaperSummary(),
    date: PAPER_DATE,
    author: PAPER_AUTHOR,
    revisionLine,
    metaLine: revisionLine ? formatMetaLine(revisionLine, PAPER_AUTHOR) : PAPER_AUTHOR,
    body,
    toc,
  };
}

export function articleJsonLd() {
  const paper = getPaper();
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: paper.title,
    description: paper.summary,
    datePublished: paper.date,
    dateModified: paper.date,
    mainEntityOfPage: `${SITE_URL}${PAPER_PATH}`,
    url: `${SITE_URL}${PAPER_PATH}`,
    author: {
      '@type': 'Person',
      name: PAPER_AUTHOR,
      affiliation: { '@type': 'Organization', name: PAPER_PUBLISHER },
    },
    publisher: { '@type': 'Organization', name: PAPER_PUBLISHER },
  };
}
