import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

describe('header bear mark', () => {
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
  it('header and sidebar no longer use the black-square raster', () => {
    for (const [f, tag] of [['src/components/layout/ClientShell.tsx', '<BrandMark'], ['src/components/layout/LeftSidebar.tsx', '<WalletBox'], ['src/components/profile/Avatar.tsx', '<BrandMark']]) {
      const s = readFileSync(f, 'utf8');
      expect(s).toContain(tag);
      expect(s).not.toContain('/ursa-logo.png');
    }
  });
});
