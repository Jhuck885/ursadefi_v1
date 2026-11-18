import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import sitemap from '@/app/sitemap';
import { ldJson } from '@/lib/site-copy';
import Paper, { generateMetadata } from '@/app/whitepaper/bitcoin-treasury/page';
import { headingId, parseMarkdown, type Inline } from '@/lib/blog/markdown';
import {
  MD_PATH,
  MD_SHA256,
  PAPER_AUTHOR,
  PAPER_PATH,
  PAPER_PUBLISHER,
  PDF_FILE,
  PDF_HREF,
  PDF_PATH,
  PDF_SHA256,
  SUMMARY_PATH,
  SUMMARY_SHA256,
  articleJsonLd,
  getPaper,
  readPaperMarkdown,
  readPaperSummary,
} from './bitcoin-treasury';

const sha256 = (p: string) => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const text = (c: Inline[]): Inline[] => c;

describe('bitcoin treasury white paper', () => {
  it('keeps the source md, summary and PDF bytes unchanged', () => {
    expect(sha256(MD_PATH)).toBe(MD_SHA256);
    expect(sha256(SUMMARY_PATH)).toBe(SUMMARY_SHA256);
    expect(sha256(PDF_PATH)).toBe(PDF_SHA256);
    expect(fs.existsSync(PDF_PATH)).toBe(true);
  });

  it('uses the summary verbatim for the page lead, description and OG text', () => {
    const summary = readPaperSummary();
    const html = renderToStaticMarkup(<Paper />);
    const meta = generateMetadata();
    expect(summary.length).toBeGreaterThan(40);
    expect(html).toContain(summary); // JSON-LD / raw
    const article = html.slice(html.indexOf('<article'));
    expect(article.includes(summary) || article.includes(summary.replaceAll("'", '&#x27;'))).toBe(true);
    expect(meta.description).toBe(summary);
    expect((meta.openGraph as { description: string }).description).toBe(summary);
    expect((meta.twitter as { description: string }).description).toBe(summary);
    expect(articleJsonLd().description).toBe(summary);
  });

  it('renders the paper title, one Download PDF button, Rev 5 meta, and the closing disclaimer', () => {
    const paper = getPaper();
    const html = renderToStaticMarkup(<Paper />);
    expect(paper.title).toBe(
      'Bitcoin as a treasury reserve, and borrowing against it: the Ledn loan loop',
    );
    expect(paper.metaLine).toBe('White paper · Rev 5 · Nov 18, 2026 · VERT');
    expect(html).toContain(paper.title);
    expect(html).toContain(paper.metaLine);
    expect(html.match(/Download PDF/g)).toHaveLength(1);
    expect(html).not.toContain('Save PDF file');
    const download = html.match(/<a\b[^>]*download="[^"]+"[^>]*>|<a\b[^>]*href="[^"]+"[^>]*download="[^"]+"[^>]*>/);
    expect(download?.[0]).toContain(`href="${PDF_HREF}"`);
    expect(download?.[0]).toContain(`download="${PDF_FILE}"`);
    expect(download?.[0]).not.toContain('target=');
    expect(html).toContain('About this paper');
    expect(html).toContain('This paper is not financial advice');
    expect(html).toContain('id="13-disclaimer"');
    expect(html).not.toContain('Not financial advice.');
    expect(html).toContain('VERT');
    expect(readPaperMarkdown()).toContain('**Author:** VERT');
    expect(paper.author).toBe('VERT');
    expect(html).not.toContain('White paper. Revision 5. November 18, 2026.');
    expect(html).not.toMatch(/November 18, 2026\.\s*Author:/);
    expect(html).not.toContain('[TOC]');
    expect(html).not.toContain('{{');
    expect(readPaperMarkdown()).not.toContain('{{');
    const article = html.slice(html.indexOf('<article'));
    const iTitle = article.indexOf(paper.title);
    const summary = readPaperSummary();
    const summaryInArticle = article.includes(summary) ? summary : summary.replaceAll("'", '&#x27;');
    const iDek = article.indexOf(summaryInArticle);
    const iMeta = article.indexOf(paper.metaLine);
    const iBtn = article.indexOf('Download PDF');
    expect(iTitle).toBeGreaterThan(-1);
    expect(iDek).toBeGreaterThan(iTitle);
    expect(iMeta).toBeGreaterThan(iDek);
    expect(iBtn).toBeGreaterThan(iMeta);
    expect(html).toContain('wp-note');
    expect(html).toContain('WHITE PAPER');
    expect(html).not.toContain('TREASURY RESEARCH');
    expect(html).not.toContain('wp-takeaways');
    expect(html).not.toContain('column-count');
  });

  it('expands the contents list and gives headings the paper\'s anchor ids', () => {
    const html = renderToStaticMarkup(<Paper />);
    expect(html).toContain('href="#1-summary"');
    expect(html).toContain('id="1-summary"');
    expect(html).toContain('href="#21-what-strategy-did"');
    expect(html).toContain('id="93-stop-rules"');
    expect(headingId(text([{ t: 'text', v: '2.1 What Strategy did' }]))).toBe('21-what-strategy-did');
    expect(headingId(text([{ t: 'text', v: '5. LTV, margin call, and liquidation math' }]))).toBe(
      '5-ltv-margin-call-and-liquidation-math',
    );
  });

  it('parses formula fences and tables in the paper', () => {
    const blocks = parseMarkdown(readPaperMarkdown());
    const codes = blocks.filter((b) => b.t === 'code');
    const tables = blocks.filter((b) => b.t === 'table');
    expect(codes.length).toBe(3);
    expect(codes.some((b) => b.t === 'code' && b.v.includes('LTV = Outstanding loan balance'))).toBe(true);
    expect(tables.length).toBeGreaterThanOrEqual(8);
    const html = renderToStaticMarkup(<Paper />);
    expect(html).toContain('LTV = Outstanding loan balance');
    expect(html).toContain('<table');
    expect(html).toContain('Typical starting LTV');
  });

  it('credits Ursa Holdings as publisher and VERT as author, with an absolute Holdings title', () => {
    const paper = getPaper();
    const meta = generateMetadata();
    const title = String((meta.title as { absolute: string }).absolute);
    const ogTitle = String((meta.openGraph as { title: string }).title);
    const twTitle = String((meta.twitter as { title: string }).title);
    const expected = `${paper.title} | ${PAPER_PUBLISHER}`;
    expect(title).toBe(expected);
    expect(ogTitle).toBe(expected);
    expect(twTitle).toBe(expected);
    expect(title).not.toContain('Ursa Invoice');
    expect(ogTitle).not.toContain('Ursa Invoice');
    expect(twTitle).not.toContain('Ursa Invoice');
    const ld = articleJsonLd();
    expect(ld.publisher).toEqual({ '@type': 'Organization', name: 'Ursa Holdings' });
    expect(ld.author).toEqual({
      '@type': 'Person',
      name: PAPER_AUTHOR,
      affiliation: { '@type': 'Organization', name: PAPER_PUBLISHER },
    });
    expect(ldJson(articleJsonLd())).not.toContain('<');
  });

  it('adds the page to the sitemap and has no banned wording in the rendered article or metadata', () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls).toContain(`https://www.ursadefi.com${PAPER_PATH}`);
    const html = renderToStaticMarkup(<Paper />);
    const meta = generateMetadata();
    const title = String((meta.title as { absolute: string }).absolute);
    // The pre-existing site footer in ClientShell shows "X (@UrsaDeFi)". That handle is
    // site-wide chrome, out of scope for this page, and is the only "DeFi" on the live page.
    const footer = fs.readFileSync('src/components/layout/ClientShell.tsx', 'utf8');
    expect(footer).toContain('@UrsaDeFi');
    const corpus = [
      html,
      title,
      String((meta.openGraph as { title: string }).title),
      String((meta.twitter as { title: string }).title),
      String(meta.description),
      JSON.stringify(articleJsonLd()),
    ].join('\n');
    const scanned = corpus.replaceAll('@UrsaDeFi', '');
    // Whole words only, so the site host ursadefi.com does not count as "DeFi".
    expect(scanned).not.toMatch(/\bDeFi\b|\bnon-custodial\b|\bself-custodial\b|\bcreators\b/i);
    expect(html).toContain('Download PDF');
  });
});
