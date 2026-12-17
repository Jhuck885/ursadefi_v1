import fs from 'node:fs';
import path from 'node:path';
import { SITE_URL } from '@/lib/site-copy';
import { formatMetaLine, getPaperFrom } from '@/lib/whitepaper/bitcoin-treasury';

export const PAPER_SLUG = 'btc-sentiment-index';
export const PAPER_PATH = `/whitepaper/${PAPER_SLUG}`;
export const PAPER_DATE = '2026-12-17';
export const PAPER_AUTHOR = 'VERT';
export const PAPER_PUBLISHER = 'Ursa Holdings';

export const PDF_FILE = 'UrsaDeFi-BTC-Sentiment-Index-White-Paper-2026-12-17-rev3.pdf';
export const PDF_HREF = `/whitepaper/${PDF_FILE}`;

export const PDF_SHA256 = '559b215d8d48f7b1577fe64ed83fef5def4882627589df02a18b8e7a6b4a39b3';
export const MD_SHA256 = '4a40a6e5ce994ab10869ac42860745d3763d207952272b3d5aeb0aafe611f819';
export const SUMMARY_SHA256 = 'bc92f0a46d018fc459fe865b6d184e917cb9fa9dd6cee8c272d0feb386255be6';

export const MD_PATH = path.join(process.cwd(), 'content', 'whitepaper', 'btc-sentiment-index.md');
export const SUMMARY_PATH = path.join(process.cwd(), 'content', 'whitepaper', 'btc-sentiment-index.summary.txt');
export const PDF_PATH = path.join(process.cwd(), 'public', 'whitepaper', PDF_FILE);

export function readPaperMarkdown(): string {
  return fs.readFileSync(MD_PATH, 'utf8');
}

export function readPaperSummary(): string {
  return fs.readFileSync(SUMMARY_PATH, 'utf8').replace(/\s+$/, '');
}

/** Parsed rev3 BTC Sentiment Index white paper for the /whitepaper/btc-sentiment-index and /blog routes. */
export function getPaper() {
  const base = getPaperFrom(MD_PATH, SUMMARY_PATH);
  return {
    ...base,
    date: PAPER_DATE,
    author: PAPER_AUTHOR,
    metaLine: base.revisionLine ? formatMetaLine(base.revisionLine, PAPER_AUTHOR) : PAPER_AUTHOR,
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
