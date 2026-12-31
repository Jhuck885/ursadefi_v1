import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GET as getLlms } from '@/app/api/v1/polaris/llms/route';
import { buildPolarisRobotsTxt } from '@/app/api/v1/polaris/robots/route';
import {
  buildPolarisSecurityTxt,
  POLARIS_SECURITY_TXT_EXPIRES,
} from '@/app/api/v1/polaris/security-txt/route';
import { buildPolarisSitemapXml, POLARIS_SITEMAP_ENTRIES } from '@/app/api/v1/polaris/sitemap/route';
import {
  POLARIS_FAQS,
  polarisBreadcrumbLdJson,
  polarisHomeLdJson,
  polarisVerifyToolLdJson,
} from './seo';

describe('PolarisOne SEO, GEO & IndexNow discovery', () => {
  it('generates dedicated polarisone.xyz robots.txt welcoming AI & search crawlers', () => {
    const txt = buildPolarisRobotsTxt();
    expect(txt).toContain('User-agent: GPTBot');
    expect(txt).toContain('User-agent: OAI-SearchBot');
    expect(txt).toContain('User-agent: PerplexityBot');
    expect(txt).toContain('User-agent: ClaudeBot');
    expect(txt).toContain('User-agent: GrokBot');
    expect(txt).toContain('Sitemap: https://polarisone.xyz/sitemap.xml');
    expect(txt).not.toContain('ursadefi.com');
  });

  it('generates dedicated polarisone.xyz sitemap.xml with zero cross-domain URLs', () => {
    const xml = buildPolarisSitemapXml();
    expect(xml).not.toContain('undefined');
    expect(xml).not.toContain('ursadefi.com');
    for (const entry of POLARIS_SITEMAP_ENTRIES) {
      expect(entry.url.startsWith('https://polarisone.xyz/')).toBe(true);
      expect(xml).toContain(`<loc>${entry.url}</loc>`);
    }
    expect(xml).toContain('<loc>https://polarisone.xyz/whitepaper.pdf</loc>');
    expect(xml).toContain('<loc>https://polarisone.xyz/llms-full.txt</loc>');
  });

  it('outputs valid Organization, SoftwareApplication, and FAQPage JSON-LD graph', () => {
    const parsed = JSON.parse(polarisHomeLdJson(true)) as { '@graph': Array<Record<string, unknown>> };
    const types = parsed['@graph'].map((node) => node['@type']);
    expect(types).toEqual(['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage']);

    const faqNode = parsed['@graph'].find((n) => n['@type'] === 'FAQPage') as {
      mainEntity: Array<{ name: string; acceptedAnswer: { text: string } }>;
    };
    expect(faqNode.mainEntity).toHaveLength(POLARIS_FAQS.length);
    expect(faqNode.mainEntity[0].name).toBe(POLARIS_FAQS[0].q);

    const crumb = JSON.parse(
      polarisBreadcrumbLdJson(true, [
        { name: 'PolarisOne', path: '/' },
        { name: 'Verify Receipt', path: '/verify' },
      ]),
    ) as { '@type': string; itemListElement: Array<{ item: string }> };
    expect(crumb['@type']).toBe('BreadcrumbList');
    expect(crumb.itemListElement[1].item).toBe('https://polarisone.xyz/verify');

    const tool = JSON.parse(polarisVerifyToolLdJson(true)) as { '@type': string; url: string };
    expect(tool['@type']).toBe('WebApplication');
    expect(tool.url).toBe('https://polarisone.xyz/verify');
  });

  it('serves Rev 4 GEO /llms-full.txt corpus without Ursa Invoice contamination', async () => {
    const res = await getLlms(new Request('https://polarisone.xyz/api/v1/polaris/llms?full=1'));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('Payout Guard');
    expect(text).toContain('Contract Guard');
    expect(text).toContain('Vendor Bank-Change Lock');
    expect(text).toContain('4.68 s');
    expect(text).toContain(POLARIS_FAQS[0].q);
    expect(text).not.toContain('Ursa Invoice');
    expect(text).not.toContain('undefined');
  });

  it('generates RFC 9116 compliant /.well-known/security.txt for polarisone.xyz', () => {
    const txt = buildPolarisSecurityTxt();
    expect(txt).toContain('Contact: https://github.com/Jhuck885/ursadefi_v1/security/advisories/new');
    expect(txt).toContain('Contact: mailto:pilots@polarisone.xyz');
    expect(txt).toContain('Canonical: https://polarisone.xyz/.well-known/security.txt');
    expect(txt).toContain('Policy: https://polarisone.xyz/trust');
    expect(txt).toContain(`Expires: ${POLARIS_SECURITY_TXT_EXPIRES}`);
    expect(Date.parse(POLARIS_SECURITY_TXT_EXPIRES)).toBeGreaterThan(Date.now());
  });

  it('ships valid 32-char hex IndexNow key file in public/', () => {
    const key = readFileSync('public/e4b9a72f5c1048d39a6f2e1c8b407d51.txt', 'utf8').trim();
    expect(key).toBe('e4b9a72f5c1048d39a6f2e1c8b407d51');
  });
});
