import fs from 'node:fs';
import path from 'node:path';
import { SITE_URL } from '@/lib/site-copy';
import { formatMetaLine, getPaperFrom } from '@/lib/whitepaper/bitcoin-treasury';

export const PAPER_SLUG = 'btc-sentiment-index';
export const PAPER_PATH = `/whitepaper/${PAPER_SLUG}`;
export const PAPER_DATE = '2026-12-18';
export const PAPER_AUTHOR = 'VERT';
export const PAPER_PUBLISHER = 'Ursa Holdings';

export const PDF_FILE = 'UrsaDeFi-BTC-Sentiment-Index-White-Paper-2026-12-18-rev4.pdf';
export const PDF_HREF = `/whitepaper/${PDF_FILE}`;

export const PDF_SHA256 = 'f907d7a4a9f9bcbfcc98db4b0d5ec9e23e650c89dcac6ed58eb845817701ce18';
export const MD_SHA256 = 'e49bbf3bd6fa2ce8233c083c5ee9fe6c327355fb699cbb5b8fc09bbaad173609';
export const SUMMARY_SHA256 = '605bafbd7bf661255322efbfafb29991c6f6f6a619660e53c5b50a060621bf60';

export const MD_PATH = path.join(process.cwd(), 'content', 'whitepaper', 'btc-sentiment-index.md');
export const SUMMARY_PATH = path.join(process.cwd(), 'content', 'whitepaper', 'btc-sentiment-index.summary.txt');
export const PDF_PATH = path.join(process.cwd(), 'public', 'whitepaper', PDF_FILE);

export function readPaperMarkdown(): string {
  return fs.readFileSync(MD_PATH, 'utf8');
}

export function readPaperSummary(): string {
  return fs.readFileSync(SUMMARY_PATH, 'utf8').replace(/\s+$/, '');
}

/** Parsed rev4 BTC Sentiment Index white paper for the /whitepaper/btc-sentiment-index and /blog routes. */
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
