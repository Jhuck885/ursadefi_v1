import { describe, it, expect } from 'vitest';
import { buildInvoiceHtml, esc } from '../invoice-html';
import { isSafeLogo } from '../invoice-logo';

const base = {
  invoice: { id: 'INV-1', to: 'Acme', receiver: 'rTEST', items: [{ desc: 'Design', qty: 1, price: 100 }] } as any,
  cleanId: 'INV-1', companyName: 'Ursa Consulting', companyTagline: '', companyAddress: '', companyCity: '',
  companyCountry: 'United States', companyPhone: '', companyEmail: '', companyWebsite: '', companyEin: '',
  companyLogoSrc: 'data:image/png;base64,AAAA', footerMarkSrc: 'data:image/png;base64,BBBB',
  subtotal: 100, platformFee: 0.5, total: 100.5, xrpFixed: '71.000000', qrDataUrl: 'data:image/png;base64,QQ', autoPrint: false,
};

describe('invoice HTML', () => {
  it('issuer logo top-left above the company name; footer uses the transparent mark', () => {
    const h = buildInvoiceHtml(base);
    expect(h.indexOf('class="company-logo"')).toBeLessThan(h.indexOf('<h1>Ursa Consulting</h1>'));
    expect(h).toContain('<img src="data:image/png;base64,BBBB" alt="" class="footer-logo" />');
    expect(h).toContain('Powered By Ursa');
    expect(h).not.toContain('Powered by ursadefi.com');
    expect(h).not.toContain('Invoiced with Ursa Invoice');
    expect(h).not.toContain('ursa-logo.png');
    expect(h).not.toContain('ursa-invoice-wordmark');
    expect(h).not.toContain('window.print');
    expect(h).toMatch(/\.footer-logo \{[\s\S]*height: 16px/);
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

describe('invoice HTML escaping (every field)', () => {
  it('no raw < " \' & from any input field', () => {
    const X = `<x"y'z&>`;
    const h = buildInvoiceHtml({
      ...base,
      invoice: { id: X, to: X, clientAddress: X, clientCityState: X, receiver: X, description: X, created_at: '2026-10-10T15:00:00Z' } as any,
      cleanId: X, companyName: X, companyTagline: X, companyAddress: X, companyCity: X, companyCountry: X,
      companyPhone: X, companyEmail: X, companyWebsite: X, companyEin: X,
      companyLogoSrc: X, footerMarkSrc: X, qrDataUrl: X, xrpFixed: X,
    });
    expect(h).not.toContain(X);
    expect(h).not.toContain('<x');
    expect(h).not.toContain(`"y`);
    expect(h).not.toContain(`'z`);
    expect(h).not.toContain('z&>');
    expect(h).toContain('&lt;x&quot;y&#39;z&amp;&gt;');
    expect(h).not.toContain('class="company-logo"'); // unsafe logo dropped inside buildInvoiceHtml
  });
  it('serviceDesc from line items is escaped too', () => {
    const h = buildInvoiceHtml({ ...base, invoice: { ...base.invoice, items: [{ desc: '<i>d</i>', qty: 1, price: 100 }] } });
    expect(h).not.toContain('<i>d</i>');
  });
});

describe('invoice HTML: destination tag (0008)', () => {
  it('shows the tag, exchange steps and the Xaman no-tag note when the invoice has a tag', () => {
    const h = buildInvoiceHtml({ ...base, invoice: { ...base.invoice, receiver: 'rUM1DNfQdRbNHR7oS5tm7VTpgt5vLc8oJW', destination_tag: 123456789 } });
    expect(h).toContain('Destination tag:</strong> <span class="tag-value" style="font-family:monospace; font-size:12px;">123456789</span>');
    expect(h).toContain('Paying from an exchange (Kraken, etc.)');
    expect(h).toContain('the app adds it automatically');
    expect(h).toContain("matched to this invoice automatically");
  });
  it('no tag block for invalid or missing tags', () => {
    for (const t of [undefined, 0, -5, 4294967296, '<b>', 1.5]) {
      const h = buildInvoiceHtml({ ...base, invoice: { ...base.invoice, destination_tag: t } });
      expect(h).not.toContain('Destination tag:');
      expect(h).not.toContain('<b>');
    }
  });
});

describe('invoice print brand accents', () => {
  it('teal heading, table rule, total and tag box; print-safe colors', async () => {
    const { buildInvoiceHtml } = await import('../invoice-html');
    const html = buildInvoiceHtml({ invoice: { id: 'X', receiver: 'rABC', destination_tag: 42, items: [] } as any, cleanId: 'X', companyName: 'C', companyTagline: '', companyAddress: '', companyCity: '', companyCountry: '', companyPhone: '', companyEmail: '', companyWebsite: '', companyEin: '', companyLogoSrc: '', footerMarkSrc: '', subtotal: 100, platformFee: 0.5, total: 100.5, xrpFixed: '50', qrDataUrl: '', autoPrint: false });
    expect(html).toContain('border-bottom: 2px solid #0D9488');
    expect(html).toContain('print-color-adjust: exact');
    expect(html).toContain('class="tag-value"');
    expect(html).toContain('rABC');
  });
});

describe('print procedure block (live-data shapes, 10/10)', () => {
  const W = 'rUM1DNfQdRbNHR7oS5tm7VTpgt5vLc8oJW';
  const mk = (invoice: any) => buildInvoiceHtml({ ...base, invoice, cleanId: String(invoice.id).replace(/^PREVIEW-/, ''), xrpFixed: '10.306122' });
  it('form preview (PREVIEW-<ms>): no QR, no address/procedure box, only the PREVIEW note', () => {
    const h = mk({ id: 'PREVIEW-1791663701365', receiver: W, items: [] });
    expect(h).not.toContain('data-testid="pay-procedure"');
    expect(h).not.toContain('class="qr-section"');
    expect(h).not.toContain(W);
    expect(h).toContain('PREVIEW: not payable');
  });
  it('saved invoice (INV-<ms>-<hex>, server tag): tag + copy, procedure below the QR, copy hidden in print', () => {
    const h = mk({ id: 'INV-1791663701365-0123456789ab', receiver: W, destination_tag: 3141592653, items: [] });
    expect(h).toContain('data-copy="3141592653"');
    expect(h.indexOf('class="qr-section"')).toBeLessThan(h.indexOf('data-testid="pay-procedure"'));
    expect(h).toMatch(/@media print \{ \.copy-btn \{ display: none !important; \} \}/);
    expect(h).not.toContain('PREVIEW: not payable');
  });
});

describe('printed invoice: RLUSD for exchange payments, no XRP QR', () => {
  it('payment line and exchange note are RLUSD; no QR section without a QR', () => {
    const h = buildInvoiceHtml({ ...base, invoice: { id: 'INV-1', receiver: 'rUM1DNfQdRbNHR7oS5tm7VTpgt5vLc8oJW', destination_tag: 42, items: [] } as any, cleanId: 'INV-1', qrDataUrl: '' });
    expect(h).toContain('Pay 101.00 RLUSD</strong> to wallet:');
    expect(h).toContain('Amount: <span class="mono">101.00 RLUSD</span>');
    expect(h).not.toMatch(/Pay [0-9.]+ XRP/);
    expect(h).not.toContain('class="qr-section"');
  });
});

describe('printed invoice RLUSD QR', () => {
  it('QR labelled as an exact RLUSD payment with the tag; address/tag text kept; preview has none', () => {
    const inv = { id: 'INV-1', receiver: 'rUM1DNfQdRbNHR7oS5tm7VTpgt5vLc8oJW', destination_tag: 42, items: [] } as any;
    const h = buildInvoiceHtml({ ...base, invoice: inv, cleanId: 'INV-1', qrDataUrl: 'data:image/png;base64,QQ' });
    expect(h).toContain('alt="RLUSD payment QR code"');
    expect(h).toContain('Scan with Xaman to pay 101.00 RLUSD (recommended) to the address and tag above');
    expect(h).toContain('with destination tag 42. Matched automatically.');
    expect(h).not.toMatch(/by hand|mark it as paid/);
    expect(h).toContain('data-copy="rUM1DNfQdRbNHR7oS5tm7VTpgt5vLc8oJW"');
    expect(h).toContain('data-copy="42"');
    expect(h).not.toContain('api.qrserver.com');
    const p = buildInvoiceHtml({ ...base, invoice: { ...inv, id: 'PREVIEW-1' }, cleanId: '1', qrDataUrl: 'data:image/png;base64,QQ' });
    expect(p).not.toContain('class="qr-section"');
  });
});
