import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

describe('invoice Powered By Ursa footer (spec-rev3)', () => {
  it('Pay page uses PoweredByUrsa, not "Invoiced with Ursa Invoice"', () => {
    const s = readFileSync('src/app/pay/[invoiceId]/PayPageClient.tsx', 'utf8');
    expect(s).toContain('PoweredByUrsa');
    expect(s).not.toMatch(/Invoiced with Ursa Invoice/);
    expect(s).not.toMatch(/ursa-invoice-wordmark/);
  });

  it('PoweredByUrsa component has exact casing and 16px mark', () => {
    const s = readFileSync('src/components/brand/PoweredByUrsa.tsx', 'utf8');
    expect(s).toContain('Powered By Ursa');
    expect(s).toContain('powered-by-mark');
    expect(s).not.toMatch(/Invoiced with/);
  });

  it('CSS centers muted 16px bear + label', () => {
    const css = readFileSync('src/app/globals.css', 'utf8');
    expect(css).toMatch(/\.powered-by \{[^}]*justify-content: center/);
    expect(css).toMatch(/\.powered-by-mark \{[^}]*width: 16px/);
    expect(css).toMatch(/\.powered-by-mark \{[^}]*height: 16px/);
    expect(css).toMatch(/color: var\(--text-muted\)/);
  });

  it('print HTML footer uses exact "Powered By Ursa" beside bear, no wordmark', () => {
    const s = readFileSync('src/lib/invoice-html.ts', 'utf8');
    expect(s).toContain('Powered By Ursa');
    expect(s).not.toContain('Powered by ursadefi.com');
    expect(s).not.toContain('Invoiced with Ursa Invoice');
    expect(s).not.toMatch(/ursa-invoice-wordmark/);
  });
});
