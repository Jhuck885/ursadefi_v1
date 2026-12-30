import fs from 'node:fs';
import path from 'node:path';
import { headingId, inlineText, parseMarkdown, type Block } from '@/lib/blog/markdown';

export const POLARIS_WHITEPAPER_PATH = '/products/polaris-one/whitepaper';
export const POLARIS_WHITEPAPER_DATE = '2026-12-29';
export const POLARIS_WHITEPAPER_AUTHOR = 'Polaris One Engineering';
export const POLARIS_WHITEPAPER_PDF_FILE = 'PolarisOne-Whitepaper-Rev3.pdf';
export const POLARIS_WHITEPAPER_PDF_HREF = `/whitepaper/${POLARIS_WHITEPAPER_PDF_FILE}`;

export type PolarisTocItem = {
  id: string;
  level: number;
  text: string;
};

export function getPolarisWhitepaper() {
  const mdPath = path.join(process.cwd(), 'content', 'whitepaper', 'polaris-one-rev2.md');
  const raw = fs.readFileSync(mdPath, 'utf8');
  const blocks = parseMarkdown(raw);
  const h1Index = blocks.findIndex((b) => b.t === 'h' && b.level === 1);
  const h1Block = h1Index !== -1 ? blocks[h1Index] : undefined;
  const title = h1Block?.t === 'h' ? inlineText(h1Block.c) : 'Polaris One Whitepaper';

  let subtitle = '';
  let byline = '';
  const body = blocks.filter((b, idx) => {
    if (idx === h1Index) return false;
    if (idx === h1Index + 1 && b.t === 'p') {
      subtitle = inlineText(b.c);
      return false;
    }
    if (idx === h1Index + 2 && b.t === 'p') {
      byline = inlineText(b.c);
      return false;
    }
    return true;
  });

  const toc: PolarisTocItem[] = body
    .filter((b): b is Extract<Block, { t: 'h' }> => b.t === 'h' && b.level === 2)
    .map((b) => ({
      id: headingId(b.c),
      level: b.level,
      text: inlineText(b.c),
    }));

  return {
    title,
    subtitle,
    byline,
    date: POLARIS_WHITEPAPER_DATE,
    body,
    toc,
  };
}
