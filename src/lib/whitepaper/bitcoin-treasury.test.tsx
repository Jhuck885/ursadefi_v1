import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import sitemap from '@/app/sitemap';
import Paper, { generateMetadata } from '@/app/whitepaper/bitcoin-treasury/page';
import { headingId, parseMarkdown, type Inline } from '@/lib/blog/markdown';
import {
  MD_PATH,
  MD_SHA256,
  PAPER_PATH,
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
    expect(html).toContain(summary);
    expect(meta.description).toBe(summary);
    expect((meta.openGraph as { description: string }).description).toBe(summary);
    expect((meta.twitter as { description: string }).description).toBe(summary);
    expect(articleJsonLd().description).toBe(summary);
  });

  it('renders the paper title, Download PDF link, disclaimer and not-financial-advice line', () => {
    const paper = getPaper();
    const html = renderToStaticMarkup(<Paper />);
    expect(paper.title).toBe(
      'Bitcoin as a treasury reserve, and borrowing against it: the Ledn loan loop',
    );
    expect(html).toContain(paper.title);
    expect(html).toContain(`href="${PDF_HREF}"`);
    expect(html).toContain('Download PDF');
    expect(html).toContain(`download="${PDF_FILE}"`);
    expect(html).toContain('Not financial advice.');
    expect(html).toContain('This paper is research and general education.');
    expect(html).toContain('Not financial, tax, or legal advice.');
    expect(html).toContain('James Huckabee, Ursa Holdings');
    expect(html).not.toMatch(/November 18, 2026\.\s*Author:/);
    expect(html).not.toContain('[TOC]');
    expect(html).not.toContain('{{');
    expect(readPaperMarkdown()).not.toContain('{{');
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

  it('adds the page to the sitemap and does not invent banned wording in page chrome', () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls).toContain(`https://www.ursadefi.com${PAPER_PATH}`);
    const html = renderToStaticMarkup(<Paper />);
    const meta = generateMetadata();
    const added = [
      'Download PDF',
      'Save PDF file',
      String(meta.description),
      String((meta.openGraph as { title: string }).title),
    ].join(' ');
    expect(added).not.toMatch(/DeFi|non-custodial|self-custodial|creators/i);
    expect(html).toContain('Download PDF');
  });
});
