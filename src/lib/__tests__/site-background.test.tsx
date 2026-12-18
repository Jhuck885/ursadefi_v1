import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { VARIANTS, buildArt, variantForPath, type BgVariant } from '@/lib/site-background';
import SiteBackground from '@/components/background/SiteBackground';
import { ProfileBannerView, readCachedProfile } from '@/components/dashboard/ProfileBanner';
import HeaderBanner from '@/components/blog/HeaderBanner';

describe('site background variants', () => {
  it('maps routes to their own variant', () => {
    expect(variantForPath('/')).toBe('home');
    expect(variantForPath('/blog')).toBe('blog');
    expect(variantForPath('/blog/getting-paid-in-stablecoins')).toBe('post');
    expect(variantForPath('/faq')).toBe('faq');
    expect(variantForPath('/products')).toBe('products');
    expect(variantForPath('/products/polaris-one')).toBe('polaris');
    expect(variantForPath('/pay/abc?t=secret')).toBe('pay');
    expect(variantForPath('/invoices')).toBe('invoices');
    expect(variantForPath('/dashboard')).toBe('dashboard');
    expect(variantForPath('/nope')).toBe('post');
  });
  it('is deterministic and differs per page', () => {
    expect(buildArt(VARIANTS.home)).toEqual(buildArt(VARIANTS.home));
    expect(buildArt(VARIANTS.home)).not.toEqual(buildArt(VARIANTS.faq));
    const seeds = Object.values(VARIANTS).map((v) => v.seed);
    expect(new Set(seeds).size).toBe(seeds.length);
  });
  it('keeps app screens calm', () => {
    for (const v of ['dashboard', 'invoices', 'clients', 'reports', 'expenses', 'profile', 'settings'] as BgVariant[]) {
      expect(VARIANTS[v].strength).toBe('app');
    }
    expect(VARIANTS.home.strength).toBe('hero');
  });
  it('renders decorative inline SVG only', () => {
    const html = renderToStaticMarkup(<SiteBackground variant="home" />);
    expect(html).toContain('aria-hidden');
    expect(html).toContain('<svg');
    expect(html).not.toMatch(/<img|url\(/);
  });
});

describe('profile banner', () => {
  it('shows the business name and a fallback avatar', () => {
    const html = renderToStaticMarkup(<ProfileBannerView name="Example Studio" />);
    expect(html).toContain('Example Studio');
    expect(html).toContain('data-variant="banner"');
  });
  it('only accepts image data URLs for the logo', () => {
    expect(readCachedProfile(JSON.stringify({ companyName: 'A', logoDataUrl: 'javascript:alert(1)' })).logoDataUrl).toBeUndefined();
    expect(readCachedProfile(JSON.stringify({ logoDataUrl: 'data:image/png;base64,AAAA' })).logoDataUrl).toBe('data:image/png;base64,AAAA');
    expect(readCachedProfile(JSON.stringify({ logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' })).logoDataUrl).toBeUndefined();
    expect(readCachedProfile(JSON.stringify({ logoDataUrl: 'https://evil.example/x.png' })).logoDataUrl).toBeUndefined();
    expect(readCachedProfile('not json')).toEqual({});
    expect(readCachedProfile(null)).toEqual({});
  });
});

describe('profile banner logo gate', () => {
  it('uses the shared isSafeLogo check', () => {
    const ok = 'data:image/webp;base64,UklGRg==';
    expect(readCachedProfile(JSON.stringify({ logoDataUrl: ok })).logoDataUrl).toBe(ok);
    expect(readCachedProfile(JSON.stringify({ logoDataUrl: 'data:image/png;base64,AA"onerror=x' })).logoDataUrl).toBeUndefined();
    expect(readCachedProfile(JSON.stringify({ logoDataUrl: 42 })).logoDataUrl).toBeUndefined();
  });
});

describe('blog header banner', () => {
  it('announces the title once', () => {
    const html = renderToStaticMarkup(<HeaderBanner name="x" title="T" />);
    expect(html.match(/alt="T"/g)).toHaveLength(1);
    expect(html).toContain('alt=""');
  });
});
