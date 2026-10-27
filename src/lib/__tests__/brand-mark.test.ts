import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'fs';

describe('header bear mark (avatar / invoice chrome mask)', () => {
  it('ursa-mark.png is RGBA (colour type 6), so the background is transparent', () => {
    const b = readFileSync('public/ursa-mark.png');
    expect(b.subarray(1, 4).toString()).toBe('PNG');
    expect(b[25]).toBe(6); // IHDR colour type: truecolour + alpha
  });
  it('CSS: black in light, white in dark, no shadow', () => {
    const css = readFileSync('src/app/globals.css', 'utf8');
    expect(css).toMatch(/\.brand-mark \{[^}]*background-color: #000;[^}]*mask: url\('\/ursa-mark\.png'\)[^}]*box-shadow: none/);
    expect(css).toMatch(/\.dark \.brand-mark \{\s*background-color: #fff;/);
  });
  it('avatar still uses BrandMark; header no longer uses the black-square raster', () => {
    for (const [f, tag] of [['src/components/profile/Avatar.tsx', '<BrandMark'], ['src/components/layout/LeftSidebar.tsx', '<WalletBox']]) {
      const s = readFileSync(f, 'utf8');
      expect(s).toContain(tag);
      expect(s).not.toContain('/ursa-logo.png');
    }
  });
});

describe('chrome wordmark (spec-rev3)', () => {
  it('ships Designer transparent light/dark SVGs under public/wordmark/', () => {
    for (const f of [
      'public/wordmark/ursa-invoice-wordmark-light.svg',
      'public/wordmark/ursa-invoice-wordmark-dark.svg',
      'public/wordmark/ursa-wordmark-light.svg',
      'public/wordmark/ursa-wordmark-dark.svg',
      'public/wordmark/ursa-invoice-wordmark.svg',
    ]) {
      expect(existsSync(f), f).toBe(true);
    }
  });
  it('Wordmark component uses transparent SVGs (no opaque light PNG box)', () => {
    const s = readFileSync('src/components/layout/Wordmark.tsx', 'utf8');
    expect(s).toMatch(/\$\{base\}-light\.svg/);
    expect(s).toMatch(/\$\{base\}-dark\.svg/);
    expect(s).toMatch(/ursa-invoice-wordmark/);
    expect(s).not.toMatch(/-light-\d+\.png/);
  });
  it('header BrandLink uses Wordmark, not BrandMark or ursa-logo raster', () => {
    const s = readFileSync('src/components/layout/ClientShell.tsx', 'utf8');
    expect(s).toContain('<Wordmark');
    expect(s).not.toContain('<BrandMark');
    expect(s).not.toContain('/ursa-logo.png');
  });
  it('landing and login use Wordmark (chrome only)', () => {
    for (const f of ['src/app/HomeClient.tsx', 'src/app/login/page.tsx']) {
      const s = readFileSync(f, 'utf8');
      expect(s).toContain('<Wordmark');
      expect(s).not.toContain('<BrandMark');
    }
  });
  it('invoice-html still has no Ursa Invoice wordmark header (Powered By Ursa footer is #58)', () => {
    const s = readFileSync('src/lib/invoice-html.ts', 'utf8');
    expect(s).not.toMatch(/ursa-invoice-wordmark/);
    // "Powered By Ursa" is intentional once #58 is in the batch (see powered-by.test.ts).
  });
  it('CSS toggles light/dark wordmark images', () => {
    const css = readFileSync('src/app/globals.css', 'utf8');
    expect(css).toMatch(/\.wordmark \.wordmark-dark \{\s*display: none;/);
    expect(css).toMatch(/\.dark \.wordmark \.wordmark-light \{\s*display: none;/);
  });
});
