import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : []; });
import { C, FAQ, HOW_IT_WORKS, META, faqJsonLd, siteJsonLd, faqAnswer, ldJson, SITE_URL } from './site-copy';
import { PLATFORM_FEE_PERCENT_LABEL } from './constants';
import robots, { CRAWLERS } from '../app/robots';
import sitemap from '../app/sitemap';
import { qtyText } from './pay-link';

describe('canonical copy (section 4)', () => {
  it('14 FAQ answers, each opening with its canonical sentence', () => {
    expect(FAQ).toHaveLength(14);
    expect(HOW_IT_WORKS).toHaveLength(3);
    const leads = FAQ.map((f) => f.lead);
    for (const c of [C.C1, C.C2, C.C3, C.C4, C.C5, C.C6, C.C7, C.C15]) expect(leads).toContain(c);
    expect(FAQ[8].rest).not.toMatch(/Held/);
    expect(FAQ[8].rest).toMatch(/private/);
  });
  it('meta titles match the spec; descriptions carry the fee label and $25 minimum', () => {
    expect(META.home.title.length).toBe(59);
    expect(META.faq.title.length).toBe(55);
    expect(META.home.description).toContain(PLATFORM_FEE_PERCENT_LABEL);
    expect(META.faq.description).toContain(PLATFORM_FEE_PERCENT_LABEL);
    expect(META.home.description).toContain('$25');
    expect(META.faq.description).toContain('$25');
  });
  it('Q6 says the fee is RLUSD (default) or XRP, not USDC; /help and home carry no never-claim wording', () => {
    const q6 = 'You pay the fee in RLUSD (the default) or in XRP at the live price; USDC is not accepted for the fee.';
    expect(FAQ[5].rest.endsWith(q6)).toBe(true);
    expect(faqJsonLd().mainEntity[5].acceptedAnswer.text).toContain(q6);
    expect(C.C8).toContain('in RLUSD (default) or XRP.');
    expect(readFileSync('public/llms.txt', 'utf8')).toContain('signed in Xaman, in RLUSD (default) or XRP.');
    const pages = readFileSync('src/app/help/page.tsx', 'utf8') + readFileSync('src/app/HomeClient.tsx', 'utf8');
    for (const bad of [/custodial/i, /guarantee/i, /1099/, /tax csv/i, /\bmint/i, /NFT/, /full control/i, /keep your keys/i]) expect(pages).not.toMatch(bad);
  });
  it('payment-check and exchange wording is hedged and covers manual mark-paid', () => {
    const all = JSON.stringify([C, FAQ, HOW_IT_WORKS, META, siteJsonLd(), faqJsonLd()]) + readFileSync('public/llms.txt', 'utf8') + readFileSync('src/lib/exchange-copy.ts', 'utf8');
    expect(all).not.toMatch(/can only send XRP/i);
    expect(all).not.toMatch(/before it marks the invoice paid/);
    expect(all).toContain('RLUSD is recommended for exchange payments');
    expect(all).not.toMatch(/typically send only XRP/);
    const paid = FAQ.find((f) => f.q === 'How does Ursa Invoice know an invoice is paid?')!;
    expect(paid.lead).toContain(`You can also mark an invoice paid by hand; the ${PLATFORM_FEE_PERCENT_LABEL} fee is still due either way.`);
    expect(HOW_IT_WORKS.map((h) => h.body).join(' ')).toContain('marks the invoice paid automatically');
  });
  it('never-claim words and the old XRP wording are absent', () => {
    const all = JSON.stringify([C, FAQ, HOW_IT_WORKS, META, siteJsonLd(), faqJsonLd()]) + readFileSync('public/llms.txt', 'utf8');
    for (const bad of [/settle in XRP/i, /non-custodial/i, /regulated/i, /guarantee/i, /100%/, /tax-compliant/i, /urn:ursadefi:fee/, /#t=/, /pay_token/]) expect(all).not.toMatch(bad);
  });
});

describe('JSON-LD (schema.org)', () => {
  it('Organization, WebSite, SoftwareApplication with fee Offer', () => {
    const g = siteJsonLd()['@graph'] as any[];
    expect(siteJsonLd()['@context']).toBe('https://schema.org');
    expect(g.map((x) => x['@type'])).toEqual(['Organization', 'WebSite', 'SoftwareApplication']);
    const app = g[2];
    expect(app.offers['@type']).toBe('Offer');
    expect(app.offers.description).toBe(`${C.C5} ${C.C6}`);
    expect(app.offers.eligibleTransactionVolume).toMatchObject({ '@type': 'PriceSpecification', minPrice: 25, priceCurrency: 'USD' });
    for (const x of g) expect(String(x['@id'])).toMatch(/^https:\/\/www\.ursadefi\.com\//);
  });
  it('FAQPage mirrors the page copy word for word', () => {
    const f = faqJsonLd();
    expect(f['@type']).toBe('FAQPage');
    expect(f.mainEntity).toHaveLength(14);
    f.mainEntity.forEach((q: any, i: number) => {
      expect(q['@type']).toBe('Question');
      expect(q.name).toBe(FAQ[i].q);
      expect(q.acceptedAnswer).toEqual({ '@type': 'Answer', text: faqAnswer(FAQ[i]) });
    });
  });
  it('ldJson cannot break out of the script tag', () => {
    expect(ldJson({ a: '</script><script>x' })).not.toContain('</script>');
  });
});

describe('robots.txt / sitemap.xml / llms.txt', () => {
  it('allows each named crawler, but /pay and /api stay disallowed for all', () => {
    expect([...CRAWLERS]).toEqual(['OAI-SearchBot', 'ChatGPT-User', 'GPTBot', 'PerplexityBot', 'Google-Extended', 'Googlebot', 'Bingbot', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User']);
    const r = robots();
    const rules = r.rules as any[];
    expect(rules.map((x) => x.userAgent)).toEqual([...CRAWLERS, '*']);
    for (const x of rules) {
      expect(x.allow).toBe('/');
      expect(x.disallow).toContain('/pay/');
      expect(x.disallow).toContain('/api/');
    }
    expect(r.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
  });
  it('sitemap: canonical www, includes /faq, never /pay', () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls).toContain('https://www.ursadefi.com/faq');
    expect(urls).toContain('https://www.ursadefi.com/products');
    expect(urls).toContain('https://www.ursadefi.com/products/polaris-one');
    expect(urls.every((u) => u.startsWith('https://www.ursadefi.com/'))).toBe(true);
    expect(urls.some((u) => u.includes('/pay'))).toBe(false);
  });
  it('llms.txt uses canonical sentences and is labeled an emerging convention', () => {
    const t = readFileSync('public/llms.txt', 'utf8');
    expect(t.startsWith('# Ursa Invoice\n')).toBe(true);
    for (const c of [C.C1, C.C2, C.C3, C.C4, C.C5, C.C6, C.C7, C.C8, C.C9, C.C15]) expect(t).toContain(c);
    expect(t).toMatch(/emerging convention/);
    expect(t).toContain('Site: https://www.ursadefi.com/');
  });
});

describe('C9 wording in API routes and profile', () => {
  it('no custody absolutes or tax-CSV/mint unlock promises in src/app/api, profile, settings, or InvoiceCard', () => {
    const files = [
      ...walk('src/app/api').filter((f) => !f.includes('__tests__')),
      'src/app/profile/page.tsx',
      'src/app/settings/page.tsx',
      'src/components/invoice/InvoiceCard.tsx',
    ];
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const t = readFileSync(f, 'utf8');
      for (const bad of [/non-custodial/i, /non_custodial/i, /\bcustodial\b/i, /100% /, /guarantee/i, /unlocks tax CSV/i, /keep your keys/i, /full control/i]) {
        expect([f, bad.test(t)]).toEqual([f, false]);
      }
    }
  });
  it('settings and profile reuse C9 key-handling wording', () => {
    const c9 = "Client payments go wallet to wallet on the XRP Ledger. You sign in Xaman. Ursa Invoice doesn't receive your keys.";
    const settings = readFileSync('src/app/settings/page.tsx', 'utf8');
    const profile = readFileSync('src/app/profile/page.tsx', 'utf8');
    expect(settings).toContain(c9.replace("'", '&apos;'));
    expect(profile).toContain(c9.replace("'", '&apos;'));
  });
  it('nft-metadata name is Ursa Invoice ${id}, not doubled Invoice', () => {
    const t = readFileSync('src/app/api/nft-metadata/[id]/route.ts', 'utf8');
    expect(t).toContain('const name = `Ursa Invoice ${id}`;');
    expect(t).not.toMatch(/Ursa Invoice Invoice/);
  });
});

describe('#18 nits', () => {
  it('qtyText never shows NaN', () => {
    expect(qtyText(2)).toBe('2');
    expect(qtyText(1.5)).toBe('1.5');
    for (const b of [NaN, Infinity, null, undefined, -1, '3']) expect(qtyText(b)).toBe('—');
  });
});
