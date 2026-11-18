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
export const PDF_FILE = 'Bitcoin-Treasury-White-Paper-2026-11-18-rev5.pdf';
export const PDF_HREF = `/whitepaper/${PDF_FILE}`;

export const PDF_SHA256 = 'a91696de81f978953219bf87133157ff3edc999a62b0ba15bee9d1f682c14505';
export const MD_SHA256 = '1c5e8b9500e47194681f7937152cd66e84d7a0e4b3ab0a6ee70e5059573977f1';
export const SUMMARY_SHA256 = '4de3101da674955ee206254febde0db7d89ac5ccca209659ae6e8300f242eae4';

export const MD_PATH = path.join(process.cwd(), 'content', 'whitepaper', 'bitcoin-treasury.md');
export const SUMMARY_PATH = path.join(process.cwd(), 'content', 'whitepaper', 'bitcoin-treasury.summary.txt');
export const PDF_PATH = path.join(
  process.cwd(),
  'public',
  'whitepaper',
  'Bitcoin-Treasury-White-Paper-2026-11-18-rev5.pdf',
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

export const FIXTURE_MD_PATH = path.join(
  process.cwd(),
  'src',
  'lib',
  'whitepaper',
  '__fixtures__',
  'research-note.md',
);
export const FIXTURE_SUMMARY_PATH = path.join(
  process.cwd(),
  'src',
  'lib',
  'whitepaper',
  '__fixtures__',
  'research-note.summary.txt',
);

export function getPaperFrom(mdPath: string, summaryPath: string) {
  // Source file is kept byte-for-byte. Split consecutive bold rows only at parse time,
  // lift revision into the meta line, and skip those two source lines in the body.
  const md = fs.readFileSync(mdPath, 'utf8').replace(/^(\*\*[^\n]+\*\*)\n(\*\*[^\n]+\*\*)/m, '$1\n\n$2');
  const summary = fs.readFileSync(summaryPath, 'utf8').replace(/\s+$/, '');
  const blocks = parseMarkdown(md);
  const h1 = blocks.find((b) => b.t === 'h' && b.level === 1);
  const title = h1 && h1.t === 'h' ? inlineText(h1.c) : '';
  const revisionLine = revisionLineFromMarkdown(md);
  // A plain paragraph right after the H1 and before the revision line is the dek (rev6+).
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
    /** Dek from the md when present; otherwise the cleared summary (rev5). */
    dek: dek || summary,
    date: PAPER_DATE,
    author: PAPER_AUTHOR,
    revisionLine,
    metaLine: revisionLine ? formatMetaLine(revisionLine, PAPER_AUTHOR) : PAPER_AUTHOR,
    body,
    toc,
  };
}

/** Production page always loads the cleared live revision from content/. */
export function getPaper() {
  return getPaperFrom(MD_PATH, SUMMARY_PATH);
}

/** Test and evidence fixture only. Never used by the production page. */
export function getFixturePaper() {
  return getPaperFrom(FIXTURE_MD_PATH, FIXTURE_SUMMARY_PATH);
}

/** Local evidence only: WP_RESEARCH_NOTE_PREVIEW=<md path> renders an uncleared md. Unset in production. */
export function getPagePaper() {
  const preview = process.env.WP_RESEARCH_NOTE_PREVIEW;
  if (preview && process.env.NODE_ENV !== 'production') return getPaperFrom(preview, SUMMARY_PATH);
  return getPaper();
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
