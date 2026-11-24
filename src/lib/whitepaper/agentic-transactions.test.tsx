import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import sitemap from '@/app/sitemap';
import { ldJson } from '@/lib/site-copy';
import Paper, { generateMetadata } from '@/app/whitepaper/agentic-transactions/page';
import { headingId, type Inline } from '@/lib/blog/markdown';
import { assembleNote, type ExhibitBlock } from '@/lib/whitepaper/research-note';
import {
  MD_PATH,
  MD_SHA256,
  PAPER_AUTHOR,
  PAPER_PATH,
  PAPER_PUBLISHER,
  SUMMARY_PATH,
  SUMMARY_SHA256,
  articleJsonLd,
  getPaper,
  readPaperMarkdown,
  readPaperSummary,
} from './agentic-transactions';

const sha256 = (p: string) => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const text = (c: Inline[]): Inline[] => c;

const DISCLOSURE =
  'Ursa Holdings builds Ursa Invoice, an XRP Ledger invoicing app where users bill in U.S. dollars and settle in RLUSD by default [31], and is testing Polaris One, a pre-payment invoice check that fails an invoice or sends it to a person.';

const EXHIBIT_TITLES = [
  'Published projections on agentic transactions',
  'Enterprise software agents for buying, by status',
  'Agent payment efforts, by status',
  'Fastenal digital reorder metrics',
  'Where Grainger and Fastenal capture reorders today',
  'MRO reorder loop steps and the agent-related tools that exist today',
] as const;

describe('agentic transactions white paper', () => {
  it('keeps the published md and summary bytes unchanged', () => {
    expect(sha256(MD_PATH)).toBe(MD_SHA256);
    expect(sha256(SUMMARY_PATH)).toBe(SUMMARY_SHA256);
  });

  it('differs from the source draft only on the revision meta line', () => {
    const md = readPaperMarkdown();
    expect(md).toContain('**White paper. Revision 1. November 24, 2026.**');
    expect(md).not.toContain('Draft 1, for review');
    const lines = md.split('\n');
    const meta = lines.filter((l) => l.startsWith('**White paper.'));
    expect(meta).toEqual(['**White paper. Revision 1. November 24, 2026.**']);
    expect(md).toContain(DISCLOSURE);
  });

  it('uses the summary verbatim for the description and OG text, and the md dek as the page lead', () => {
    const summary = readPaperSummary();
    const paper = getPaper();
    const html = renderToStaticMarkup(<Paper />);
    const meta = generateMetadata();
    expect(summary.length).toBeGreaterThan(40);
    expect(paper.summary).toBe(summary);
    expect(html).toContain(summary);
    expect(meta.description).toBe(summary);
    expect((meta.openGraph as { description: string }).description).toBe(summary);
    expect((meta.twitter as { description: string }).description).toBe(summary);
    expect(articleJsonLd().description).toBe(summary);
    const article = html.slice(html.indexOf('<article'));
    const dek = paper.dek;
    expect(dek).toBe(
      'This paper reviews where AI agents that buy and pay stand in late 2026. It covers published forecasts, what Salesforce, SAP and the payment networks have shipped or announced, and how Grainger and Fastenal already run digital reorder loops for industrial and manufacturing customers.',
    );
    const dekInArticle = article.includes(dek) ? dek : dek.replaceAll("'", '&#x27;');
    expect(article).toContain(dekInArticle);
  });

  it('renders the paper title, Rev 1 meta, no PDF link, TOC, six exhibits, references and the disclosure', () => {
    const paper = getPaper();
    const html = renderToStaticMarkup(<Paper />);
    expect(paper.title).toBe(
      'Agentic transactions: what has shipped, what is projected, and where industrial supply fits',
    );
    expect(paper.metaLine).toBe('White paper · Rev 1 · Nov 24, 2026 · James Huckabee');
    expect(paper.author).toBe('James Huckabee');
    expect(html).toContain(paper.title);
    expect(html).toContain(paper.metaLine);
    expect(html).not.toContain('Download PDF');
    expect(html).not.toContain('wp-download');
    expect(html).not.toMatch(/download="/);
    expect(html).toContain('About this paper');
    expect(html).toContain(DISCLOSURE);
    expect(html).toContain('id="8-disclosure"');
    expect(html).toContain('href="#8-disclosure"');
    expect(html).toContain('id="9-references"');
    expect(html).toContain('href="#9-references"');
    expect(html).toContain('href="#1-summary"');
    expect(html).toContain('id="1-summary"');
    expect(html).toContain('href="#31-salesforce"');
    expect(html).toContain('id="31-salesforce"');
    expect(headingId(text([{ t: 'text', v: '3.1 Salesforce' }]))).toBe('31-salesforce');
    expect(headingId(text([{ t: 'text', v: '8. Disclosure' }]))).toBe('8-disclosure');
    expect(html).not.toContain('White paper. Revision 1. November 24, 2026.');
    expect(html).not.toContain('[TOC]');
    expect(html).not.toContain('{{');
    expect(readPaperMarkdown()).not.toContain('{{');
    expect(readPaperMarkdown()).toContain('**Author:** James Huckabee, Ursa Holdings');
    const article = html.slice(html.indexOf('<article'));
    const iTitle = article.indexOf(paper.title);
    const dekInArticle = article.includes(paper.dek) ? paper.dek : paper.dek.replaceAll("'", '&#x27;');
    const iDek = article.indexOf(dekInArticle);
    const iMeta = article.indexOf(paper.metaLine);
    const iToc = article.indexOf('href="#1-summary"');
    const iDisclosure = article.indexOf('id="8-disclosure"');
    const iRefs = article.indexOf('id="9-references"');
    expect(iTitle).toBeGreaterThan(-1);
    expect(iDek).toBeGreaterThan(iTitle);
    expect(iMeta).toBeGreaterThan(iDek);
    expect(iToc).toBeGreaterThan(iMeta);
    expect(iDisclosure).toBeGreaterThan(iToc);
    expect(iRefs).toBeGreaterThan(iDisclosure);
    expect(html).toContain('wp-note');
    expect(html).toContain('WHITE PAPER');
    expect(html).toContain('wp-takeaways');
    const note = assembleNote(paper.body);
    const exhibits = note.blocks.filter((b): b is ExhibitBlock => b.t === 'exhibit');
    expect(exhibits).toHaveLength(6);
    expect(exhibits.map((e) => e.title)).toEqual([...EXHIBIT_TITLES]);
    expect(exhibits.every((e) => e.kind === 'table' && (e.source ?? '').startsWith('Source:'))).toBe(true);
    expect(article).toContain('<table');
    expect((article.match(/<table/g) ?? []).length).toBe(6);
    expect(article).not.toContain('**Exhibit');
    expect(article).not.toMatch(/Exhibit\s+\d+:/);
    // References list is present with numbered sources and bare URLs.
    expect(article).toContain('https://www.gartner.com/en/newsroom/press-releases/2025-10-21-gartner-unveils-top-predictions-for-it-organizations-and-users-in-2026-and-beyond');
    expect(article).toContain('All sources were accessed on November 24, 2026.');
  });

  it('credits Ursa Holdings as publisher and James Huckabee as author, with an absolute Holdings title', () => {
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
    expect(ld.author.name).toBe('James Huckabee');
    expect(ldJson(articleJsonLd())).not.toContain('<');
  });

  it('adds the page to the sitemap and has no banned wording in the rendered article or metadata', () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls).toContain(`https://www.ursadefi.com${PAPER_PATH}`);
    const html = renderToStaticMarkup(<Paper />);
    const meta = generateMetadata();
    const title = String((meta.title as { absolute: string }).absolute);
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
    expect(scanned).not.toMatch(/\bDeFi\b|\bnon-custodial\b|\bself-custodial\b|\bcreators\b/i);
    expect(html).not.toContain('Download PDF');
  });
});
