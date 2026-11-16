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

describe('chrome header lockup (BrandMark + Ursa)', () => {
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
  it('HeaderLockup uses BrandMark + Ursa word, never ursa-logo.png', () => {
    const s = readFileSync('src/components/layout/HeaderLockup.tsx', 'utf8');
    expect(s).toContain('<BrandMark');
    expect(s).toContain('Ursa');
    expect(s).not.toContain('/ursa-logo.png');
  });
  it('header BrandLink uses HeaderLockup, not Wordmark', () => {
    const s = readFileSync('src/components/layout/ClientShell.tsx', 'utf8');
    expect(s).toContain('<HeaderLockup');
    expect(s).not.toContain('<Wordmark');
  });
  it('landing and login: BrandMark lockup; no ursa-logo raster on chrome', () => {
    const home = readFileSync('src/app/HomeClient.tsx', 'utf8');
    expect(home).toContain('<BrandMark');
    expect(home).not.toContain('/ursa-logo.png');
    expect(home).toMatch(/>\s*Login\s*</);
    expect(home).toContain('href="/signup"');
    expect(home).not.toMatch(/USDC/);
    expect(home).toContain('Demo Co');
    const login = readFileSync('src/app/login/page.tsx', 'utf8');
    expect(login).toContain('<HeaderLockup');
    expect(login).not.toContain('<Wordmark');
    expect(login).not.toContain('/ursa-logo.png');
  });
  it('invoice-html still has no Ursa Invoice wordmark header (Powered By Ursa footer is #58)', () => {
    const s = readFileSync('src/lib/invoice-html.ts', 'utf8');
    expect(s).not.toMatch(/ursa-invoice-wordmark/);
  });
  it('CSS toggles light/dark wordmark images (assets retained) and lockup', () => {
    const css = readFileSync('src/app/globals.css', 'utf8');
    expect(css).toMatch(/\.wordmark \.wordmark-dark \{\s*display: none;/);
    expect(css).toMatch(/\.dark \.wordmark \.wordmark-light \{\s*display: none;/);
    expect(css).toMatch(/\.header-lockup/);
  });
});
