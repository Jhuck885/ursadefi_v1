import { describe, expect, it } from 'vitest';
// @ts-ignore - plain ESM config
import nextConfig from '../../next.config.mjs';

describe('next.config security headers', () => {
  it('sets HSTS and a non-wildcard ACAO on the catch-all, * only for nft-metadata', async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r: any) => r.source === '/:path*')!;
    const get = (r: any, k: string) => r.headers.find((h: any) => h.key === k)?.value;
    expect(get(all, 'Strict-Transport-Security')).toMatch(/max-age=63072000/);
    expect(get(all, 'Access-Control-Allow-Origin')).toBe('https://www.ursadefi.com');
    const nft = rules.find((r: any) => r.source === '/api/nft-metadata/:path*')!;
    expect(get(nft, 'Access-Control-Allow-Origin')).toBe('*');
  });
});

describe('next.config redirects', () => {
  it('sends /about to /help permanently (308)', async () => {
    const rules = await nextConfig.redirects!();
    expect(rules).toContainEqual({ source: '/about', destination: '/help', permanent: true });
  });
});
