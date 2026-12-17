import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import sitemap from '@/app/sitemap';
import Paper, { generateMetadata } from '@/app/whitepaper/btc-sentiment-index/page';
import { assembleNote } from '@/lib/whitepaper/research-note';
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
} from './btc-sentiment-index';

const sha256 = (p: string) => createHash('sha256').update(fs.readFileSync(p)).digest('hex');

describe('btc sentiment index white paper (rev3)', () => {
  it('keeps the source md, summary, and PDF bytes unchanged', () => {
    expect(sha256(MD_PATH)).toBe(MD_SHA256);
    expect(sha256(SUMMARY_PATH)).toBe(SUMMARY_SHA256);
    expect(sha256(PDF_PATH)).toBe(PDF_SHA256);
    expect(fs.existsSync(PDF_PATH)).toBe(true);
  });

  it('uses summary verbatim for meta/OG/JSON-LD and includes Download PDF + /btc-sentiment link', () => {
    const summary = readPaperSummary();
    const paper = getPaper();
    const html = renderToStaticMarkup(<Paper />);
    const meta = generateMetadata();

    expect(summary.length).toBeGreaterThan(40);
    expect(paper.summary).toBe(summary);
    expect(meta.description).toBe(summary);
    expect((meta.openGraph as { description: string }).description).toBe(summary);
    expect((meta.twitter as { description: string }).description).toBe(summary);
    expect(articleJsonLd().description).toBe(summary);
    expect(paper.author).toBe(PAPER_AUTHOR);
    expect(paper.metaLine).toBe('White paper · Rev 3 · Dec 17, 2026 · VERT');
    expect(PAPER_PUBLISHER).toBe('Ursa Holdings');

    expect(html).toContain(paper.title);
    expect(html).toContain(paper.metaLine);
    expect(html).toContain(`href="${PDF_HREF}"`);
    expect(html).toContain(`download="${PDF_FILE}"`);
    expect(html.match(/Download PDF/g)).toHaveLength(1);
    expect(html).toContain('href="/btc-sentiment"');
    expect(html).toContain('wp-takeaways');
    expect(html).toContain('id="8-disclaimer"');
    expect(html).toContain('Experimental prototype. Not financial advice.');
  });

  it('contains exhibits, chart specs, and rev3 compliant wording', () => {
    const md = readPaperMarkdown();
    const paper = getPaper();
    const note = assembleNote(paper.body);
    const exhibits = note.blocks.filter((b) => b.t === 'exhibit');
    expect(exhibits.length).toBeGreaterThanOrEqual(8);
    expect(md).toContain("Polymarket's international markets");
    expect(md).not.toMatch(/independent US-dollar trader pool/i);
    expect(md).not.toContain('{{');
  });

  it('is listed in sitemap alongside /btc-sentiment', () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls).toContain(`https://www.ursadefi.com${PAPER_PATH}`);
    expect(urls).toContain('https://www.ursadefi.com/btc-sentiment');
  });
});
