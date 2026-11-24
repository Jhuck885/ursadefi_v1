import fs from 'node:fs';
import path from 'node:path';
import { headingId, inlineText, parseMarkdown, type Block } from '@/lib/blog/markdown';
import { SITE_URL } from '@/lib/site-copy';
import { formatMetaLine, type TocItem } from '@/lib/whitepaper/bitcoin-treasury';

export const PAPER_SLUG = 'agentic-transactions';
export const PAPER_PATH = `/whitepaper/${PAPER_SLUG}`;
export const PAPER_DATE = '2026-11-24';
/** Page, metadata and JSON-LD author. The source-md byline is skipped and is not shown. */
export const PAPER_AUTHOR = 'James Huckabee';
export const PAPER_PUBLISHER = 'Ursa Holdings';

export const MD_SHA256 = 'c7043993544d36e7114b95609e5128266f914d4850c07c46330fe4fed67c58c5';
export const SUMMARY_SHA256 = '09dfb07ff4643adedfda65a814a2777e5cdddc0e22b5f7e4dd4480d2886eb764';

export const MD_PATH = path.join(process.cwd(), 'content', 'whitepaper', 'agentic-transactions.md');
export const SUMMARY_PATH = path.join(process.cwd(), 'content', 'whitepaper', 'agentic-transactions.summary.txt');

export function readPaperMarkdown(): string {
  return fs.readFileSync(MD_PATH, 'utf8');
}

/** Verbatim page description and OG text. Trailing newline from the source file is trimmed. */
export function readPaperSummary(): string {
  return fs.readFileSync(SUMMARY_PATH, 'utf8').replace(/\s+$/, '');
}

function revisionLineFromMarkdown(md: string): string | undefined {
  const m = md.match(/^\*\*(White paper\.[^*]+)\*\*/m);
  return m?.[1]?.trim();
}

function isLiftedMetaBlock(b: Block): boolean {
  if (b.t !== 'p') return false;
  const t = inlineText(b.c).trim();
  return /^White paper\./i.test(t) || /^Author:/i.test(t);
}

export function getPaperFrom(mdPath: string, summaryPath: string) {
  // Source file is kept byte-for-byte except the publish-time revision line.
  // Split consecutive bold rows only at parse time, lift revision into the
  // meta line, and skip those two source lines in the body.
  const md = fs.readFileSync(mdPath, 'utf8').replace(/^(\*\*[^\n]+\*\*)\n(\*\*[^\n]+\*\*)/m, '$1\n\n$2');
  const summary = fs.readFileSync(summaryPath, 'utf8').replace(/\s+$/, '');
  const blocks = parseMarkdown(md);
  const h1 = blocks.find((b) => b.t === 'h' && b.level === 1);
  const title = h1 && h1.t === 'h' ? inlineText(h1.c) : '';
  const revisionLine = revisionLineFromMarkdown(md);
  const h1At = blocks.findIndex((b) => b.t === 'h' && b.level === 1);
  const after = blocks[h1At + 1];
  const dekBlock = h1At !== -1 && after && after.t === 'p' && !isLiftedMetaBlock(after) && blocks.slice(h1At + 2).some(isLiftedMetaBlock) ? after : null;
  const dek = dekBlock && dekBlock.t === 'p' ? inlineText(dekBlock.c).trim() : '';
  const body = blocks.filter((b) => b !== dekBlock && !(b.t === 'h' && b.level === 1) && !isLiftedMetaBlock(b));
  const toc: TocItem[] = body
    .filter((b): b is Extract<Block, { t: 'h' }> => b.t === 'h' && b.level >= 2 && b.level <= 3)
    .map((b) => {
      const text = inlineText(b.c);
      return { id: headingId(b.c), level: b.level, text, c: b.c };
    })
    .filter((item) => item.text.toLowerCase() !== 'contents');
  return {
    title,
    summary,
    dek: dek || summary,
    date: PAPER_DATE,
    author: PAPER_AUTHOR,
    revisionLine,
    metaLine: revisionLine ? formatMetaLine(revisionLine, PAPER_AUTHOR) : PAPER_AUTHOR,
    body,
    toc,
  };
}

/** Production page always loads the live revision from content/. */
export function getPaper() {
  return getPaperFrom(MD_PATH, SUMMARY_PATH);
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
