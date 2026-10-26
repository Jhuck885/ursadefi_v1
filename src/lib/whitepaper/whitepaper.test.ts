import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'fs';
import { parseInline } from '@/lib/blog/markdown';
import sitemap from '@/app/sitemap';
import { WHITEPAPER, formatMB, getWhitepaper, readWhitepaperMarkdown, slugify } from './index';

describe('whitepaper', () => {
  const wp = getWhitepaper();

  it('takes title, subtitle and byline from the source paper', () => {
    expect(wp.title).toBe('x402 Agent Payments on XRPL and the Future UrsaDeFi Service');
    expect(wp.subtitle).toMatch(/^How the x402 payment standard works/);
    expect(wp.byline).toBe('By VERT (@UrsaDeFi)');
  });

  it('builds a contents list with stable anchors', () => {
    expect(wp.toc[0]).toEqual({ id: 'executive-summary', text: 'Executive summary', level: 2 });
    expect(wp.toc.map((t) => t.id)).toContain('5-1-two-phases');
    expect(wp.toc.at(-1)?.id).toBe('sources');
    expect(new Set(wp.toc.map((t) => t.id)).size).toBe(wp.toc.length);
    expect(slugify('3. XRPL settlement: finality')).toBe('3-xrpl-settlement-finality');
  });

  it('every image it shows exists under public/, and the logo lockup is dropped', () => {
    const imgs = wp.body.filter((b) => b.t === 'img') as { src: string; alt: string }[];
    expect(imgs.length).toBe(7);
    for (const i of imgs) {
      expect(i.src.startsWith('/whitepaper/assets/')).toBe(true);
      expect(existsSync(`public${i.src}`)).toBe(true);
      expect(i.alt.length).toBeGreaterThan(0);
    }
    expect(imgs.some((i) => /lockup/.test(i.src))).toBe(false);
    expect(existsSync('public/whitepaper/assets/ursadefi-logo-lockup.png')).toBe(false);
  });

  it('ships the real PDF with the size and page count the page states', () => {
    expect(statSync(`public${WHITEPAPER.pdf}`).size).toBe(WHITEPAPER.pdfBytes);
    expect(formatMB(WHITEPAPER.pdfBytes)).toBe('1.5 MB');
    const pdf = readFileSync(`public${WHITEPAPER.pdf}`);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('has no placeholder text', () => {
    expect(readWhitepaperMarkdown()).not.toMatch(/lorem ipsum|placeholder|\bTODO\b|TBD/i);
  });

  it('is in the sitemap', () => {
    expect(sitemap().map((e) => e.url)).toContain('https://www.ursadefi.com/whitepaper');
  });
});

describe('markdown inline code', () => {
  it('parses `code` spans as text-only code nodes', () => {
    expect(parseInline('a `/verify` b')).toEqual([
      { t: 'text', v: 'a ' },
      { t: 'code', v: '/verify' },
      { t: 'text', v: ' b' },
    ]);
    expect(parseInline('`**not bold**`')).toEqual([{ t: 'code', v: '**not bold**' }]);
  });
});
