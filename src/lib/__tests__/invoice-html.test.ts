import { describe, it, expect } from 'vitest';
import { buildInvoiceHtml, esc } from '../invoice-html';
import { isSafeLogo } from '../invoice-logo';

const base = {
  invoice: { id: 'INV-1', to: 'Acme', receiver: 'rTEST', items: [{ desc: 'Design', qty: 1, price: 100 }] } as any,
  cleanId: 'INV-1', companyName: 'Ursa Consulting', companyTagline: '', companyAddress: '', companyCity: '',
  companyCountry: 'United States', companyPhone: '', companyEmail: '', companyWebsite: '', companyEin: '',
  companyLogoSrc: 'data:image/png;base64,AAAA', footerMarkSrc: 'data:image/png;base64,BBBB',
  subtotal: 100, platformFee: 1, total: 101, xrpFixed: '71.000000', qrDataUrl: 'data:image/png;base64,QQ', autoPrint: false,
};

describe('invoice HTML', () => {
  it('issuer logo top-left above the company name; footer uses the transparent mark', () => {
    const h = buildInvoiceHtml(base);
    expect(h.indexOf('class="company-logo"')).toBeLessThan(h.indexOf('<h1>Ursa Consulting</h1>'));
    expect(h).toContain('<img src="data:image/png;base64,BBBB" alt="UrsaDeFi" class="footer-logo" />');
    expect(h).not.toContain('ursa-logo.png');
    expect(h).not.toContain('<script>');
  });
  it('C9 footer wording, no custody claims', () => {
    const h = buildInvoiceHtml(base);
    expect(h).toContain('Client payments go wallet to wallet on the XRP Ledger.');
    expect(h).not.toMatch(/non-custodial/i);
  });
  it('no logo element when there is no logo; company name is escaped', () => {
    const h = buildInvoiceHtml({ ...base, companyLogoSrc: '', companyName: '<b>x</b>' });
    expect(h).not.toContain('class="company-logo"');
    expect(h).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(esc(`"'&`)).toBe('&quot;&#39;&amp;');
  });
  it('only raster data: URLs are accepted as uploaded logos', () => {
    expect(isSafeLogo('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isSafeLogo('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    for (const bad of ['data:image/svg+xml;base64,PHN2Zz4=', 'https://evil.example/x.png', 'javascript:alert(1)', 'data:image/png;base64,AA"onerror="x', '', null])
      expect(isSafeLogo(bad)).toBe(false);
  });
});
