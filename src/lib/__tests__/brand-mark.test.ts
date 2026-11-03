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

describe('chrome header lockup (bear + Ursa)', () => {
  it('ships Designer transparent light/dark SVGs under public/wordmark/ (kept for legacy)', () => {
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
  it('HeaderLockup uses ursa-logo mark + Ursa word', () => {
    const s = readFileSync('src/components/layout/HeaderLockup.tsx', 'utf8');
    expect(s).toContain('/ursa-logo.png');
    expect(s).toContain('Ursa');
    expect(s).not.toMatch(/ursa-invoice-wordmark/);
  });
  it('header BrandLink uses HeaderLockup, not Wordmark or BrandMark', () => {
    const s = readFileSync('src/components/layout/ClientShell.tsx', 'utf8');
    expect(s).toContain('<HeaderLockup');
    expect(s).not.toContain('<Wordmark');
    expect(s).not.toContain('<BrandMark');
  });
  it('landing and login use HeaderLockup (chrome only)', () => {
    for (const f of ['src/app/HomeClient.tsx', 'src/app/login/page.tsx']) {
      const s = readFileSync(f, 'utf8');
      // Home uses sample Powered By mark; login uses HeaderLockup
      if (f.includes('login')) {
        expect(s).toContain('<HeaderLockup');
        expect(s).not.toContain('<Wordmark');
        expect(s).not.toContain('<BrandMark');
      } else {
        expect(s).not.toContain('<Wordmark');
        expect(s).not.toContain('<BrandMark');
        expect(s).toMatch(/Connect with Xaman/);
        expect(s).not.toMatch(/USDC/);
        expect(s).toContain('Demo Co');
      }
    }
  });
  it('invoice-html still has no Ursa Invoice wordmark header (Powered By Ursa footer is #58)', () => {
    const s = readFileSync('src/lib/invoice-html.ts', 'utf8');
    expect(s).not.toMatch(/ursa-invoice-wordmark/);
  });
  it('CSS toggles light/dark wordmark images (assets retained)', () => {
    const css = readFileSync('src/app/globals.css', 'utf8');
    expect(css).toMatch(/\.wordmark \.wordmark-dark \{\s*display: none;/);
    expect(css).toMatch(/\.dark \.wordmark \.wordmark-light \{\s*display: none;/);
    expect(css).toMatch(/\.header-lockup/);
  });
});
