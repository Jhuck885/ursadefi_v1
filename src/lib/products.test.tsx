import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { renderToStaticMarkup } from 'react-dom/server';
import sitemap from '@/app/sitemap';
import ProductsPage from '@/app/products/page';
import PolarisOnePage from '@/app/products/polaris-one/page';
import { PUBLIC_NAV, isNavCurrent } from '@/lib/site-nav';
import { PILOT, PILOT_HREF } from '@/lib/products';
import { SITE_URL } from '@/lib/site-copy';

const BANNED = /\bDeFi\b|\bnon-custodial\b|\bself-custodial\b|\bcreators\b/i;
const VENDORS = /\b(SAP|Oracle|NetSuite|Workday|Coupa|Ariba|Tipalti|QuickBooks|Xero|Salesforce|Dynamics)\b/;
const HIDDEN_NAMES = ['Field' + 'mark', 'Levi' + 'athan'];

function scan(text: string): string {
  return text.replaceAll('@UrsaDeFi', '');
}

describe('public nav', () => {
  it('places Products immediately left of How it works, including the mobile sheet', () => {
    expect(PUBLIC_NAV.map((item) => item.label)).toEqual([
      'Products',
      'How it works',
      'FAQ',
      'Blog',
      'Fear & Greed',
      'About',
    ]);
    expect(PUBLIC_NAV[0]).toEqual({ href: '/products', label: 'Products' });
    expect(PUBLIC_NAV[1]).toEqual({ href: '/#how', label: 'How it works' });

    const shell = readFileSync('src/components/layout/ClientShell.tsx', 'utf8');
    const desktop = shell.indexOf('site-nav-desktop');
    const sheet = shell.indexOf('className="nav-sheet"');
    expect(desktop).toBeGreaterThan(-1);
    expect(sheet).toBeGreaterThan(desktop);
    expect(shell.indexOf('<SiteNav />', desktop)).toBeGreaterThan(desktop);
    expect(shell.indexOf('<SiteNav', sheet)).toBeGreaterThan(sheet);
    expect(shell).toContain('href="/products"');
    // Pay pages keep this shell. Response headers for /pay stay in next.config.
    expect(shell).not.toMatch(/\/pay/);
    const config = readFileSync('next.config.mjs', 'utf8');
    expect(config).toContain("source: '/pay/:path*'");
    expect(config).toContain('noindex, nofollow, noarchive');
  });

  it('marks Products current on the overview and the product page', () => {
    expect(isNavCurrent('/products', '/products')).toBe(true);
    expect(isNavCurrent('/products', '/products/polaris-one')).toBe(true);
    expect(isNavCurrent('/#how', '/products')).toBe(false);
    expect(isNavCurrent('/faq', '/products')).toBe(false);
    expect(isNavCurrent('/help', '/help')).toBe(true);
    expect(isNavCurrent('/products', null)).toBe(false);
  });
});

describe('product pages', () => {
  const productsHtml = renderToStaticMarkup(<ProductsPage />);
  const polarisHtml = renderToStaticMarkup(<PolarisOnePage />);

  it('lists Polaris One and Ursa Invoice, and links through', () => {
    expect(productsHtml).toContain('Polaris One');
    expect(productsHtml).toContain('href="/products/polaris-one"');
    expect(productsHtml).toContain('View Polaris One');
    expect(productsHtml).toContain('Ursa Invoice');
    expect(productsHtml).toContain('0.5% flat fee');
    expect(productsHtml).toContain('$25');
    expect(productsHtml).toContain('RLUSD or XRP');
    expect(productsHtml).toContain('small businesses and freelancers');
    expect(productsHtml).toContain('Ursa Holdings');
    expect(productsHtml).toContain('href="/"');
  });

  it('keeps the products overview consistent with v1 verdicts', () => {
    expect(productsHtml).toContain('PASS only when policy checks and a 3-of-3 document screen agree.');
    expect(productsHtml).toContain('FAIL names the line. ESCALATE routes the invoice to a person.');
    expect(productsHtml).toContain('Verdicts are advice. Your own rules decide payment.');
    expect(productsHtml).toContain('not named here');
    expect(productsHtml).not.toContain('PASS = 0');
    expect(productsHtml).not.toMatch(VENDORS);
  });

  it('renders the public Polaris workbench without an Ursa Invoice login wall', () => {
    expect(polarisHtml).toContain('Verification API · v1');
    expect(polarisHtml).toContain('Demo sandbox');
    expect(polarisHtml).toContain('Clean invoice');
    expect(polarisHtml).toContain('Altered payout');
    expect(polarisHtml).toContain('Over cap / no PO');
    expect(polarisHtml).toContain('Verify Invoice');
    expect(polarisHtml).toContain('Demo sandbox. Scenarios use sample fixtures.');
    expect(polarisHtml).toContain('A product of Ursa Holdings');
    expect(polarisHtml).toContain('Verdicts are advice. Your own rules decide payment.');
    expect(polarisHtml).toContain('polaris-sync');
    expect(polarisHtml).toContain('/api/v1/polaris/changelog');
    expect(polarisHtml).toContain('X-Polaris-Schema-Version');
    expect(polarisHtml).toContain('X-Polaris-OpenAPI-Hash');
    expect(polarisHtml).toContain('does not merge the pull request');
    expect(polarisHtml).not.toContain('in-memory sandbox');
    expect(polarisHtml).not.toContain('PASS = 0');
    expect(polarisHtml).not.toContain('Login');
    expect(polarisHtml).not.toContain('Sign up');
    expect(polarisHtml).not.toContain('Xaman');
    expect(polarisHtml).not.toMatch(VENDORS);
    expect(polarisHtml).not.toMatch(/<img/i);
  });

  it('wires Request a Shadow-Mode Pilot to the Polaris One form', () => {
    expect(PILOT.label).toBe('Request a Shadow-Mode Pilot');
    expect(PILOT_HREF).toBe('/products/polaris-one#pilot-request');
    expect(productsHtml).toContain('href="/products/polaris-one#pilot-request"');
    expect(productsHtml).toContain('Request a Shadow-Mode Pilot');
    expect(productsHtml.match(/Request a Shadow-Mode Pilot/g)).toHaveLength(1);
    expect(productsHtml).not.toContain('mailto:');
    expect(polarisHtml).toContain('id="pilot-request"');
    expect(polarisHtml).toContain('Request a Shadow-Mode Pilot');
    expect(polarisHtml).toContain('Work email');
    expect(polarisHtml).toContain('500-5,000');
    expect(polarisHtml).toContain('name="website"');
    expect(polarisHtml).toContain('Show JSON &amp; cURL');
    expect(polarisHtml).toContain('Hide JSON &amp; cURL');
    expect(polarisHtml).not.toContain('mailto:');
  });

  it('adds both URLs to the sitemap and keeps /pay out', () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toContain(`${SITE_URL}/products`);
    expect(urls).toContain(`${SITE_URL}/products/polaris-one`);
    expect(urls.some((url) => url.includes('/pay'))).toBe(false);
    const llms = readFileSync('public/llms.txt', 'utf8');
    expect(llms).toContain('https://www.ursadefi.com/products');
    expect(llms).toContain('https://www.ursadefi.com/products/polaris-one');
  });

  it('has no banned marketing words in the pages or their source', () => {
    const source = [
      readFileSync('src/lib/products.ts', 'utf8'),
      readFileSync('src/app/products/page.tsx', 'utf8'),
      readFileSync('src/app/products/polaris-one/page.tsx', 'utf8'),
      readFileSync('docs/polaris-one/self-maintaining-integration.md', 'utf8'),
      readFileSync('src/components/polaris/PolarisWorkbench.tsx', 'utf8'),
      readFileSync('src/components/polaris/PilotRequestForm.tsx', 'utf8'),
      readFileSync('src/lib/polaris/pilot-request.ts', 'utf8'),
      readFileSync('src/app/api/v1/polaris/pilot-requests/route.ts', 'utf8'),
      productsHtml,
      polarisHtml,
    ].join('\n');
    const scanned = scan(source);
    expect(scanned).not.toMatch(BANNED);
    for (const name of HIDDEN_NAMES) expect(scanned.toLowerCase()).not.toContain(name.toLowerCase());
  });
});
