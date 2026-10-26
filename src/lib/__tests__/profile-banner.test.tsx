import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProfileBannerView, readCachedProfile } from '@/components/dashboard/ProfileBanner';
import HeaderBanner from '@/components/blog/HeaderBanner';

describe('profile banner', () => {
  it('shows the business name and a fallback avatar', () => {
    const html = renderToStaticMarkup(<ProfileBannerView name="Example Studio" />);
    expect(html).toContain('Example Studio');
    expect(html).toContain('data-testid="profile-cover"');
    expect(html).not.toContain('<svg'); // flat token gradient, no generated art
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
