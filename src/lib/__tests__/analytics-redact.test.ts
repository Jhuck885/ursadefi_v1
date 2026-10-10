import { describe, it, expect } from 'vitest';
import { redactUrl, redactEvent } from '../analytics-redact';

const O = 'https://www.ursadefi.com';

describe('analytics redaction', () => {
  it('redacts pay path and drops the #t= token', () => {
    expect(redactUrl(`${O}/pay/abc123#t=secretToken`)).toBe(`${O}/pay/[id]`);
    expect(redactUrl(`${O}/pay/abc/extra?x=1#t=z`)).toBe(`${O}/pay/[id]`);
  });
  it('drops query params and hashes', () => {
    expect(redactUrl(`${O}/invoices?id=5&utm=x#top`)).toBe(`${O}/invoices`);
  });
  it('leaves normal paths alone', () => {
    expect(redactUrl(`${O}/pricing`)).toBe(`${O}/pricing`);
    expect(redactUrl(`${O}/`)).toBe(`${O}/`);
  });
  it('handles relative urls', () => {
    expect(redactUrl('/pay/x#t=y')).toBe('/pay/[id]');
  });
  it('no r-address survives', () => {
    const addr = 'rN7n7otQDd6FczFgLdSqtcsAUxDkw6fzRH';
    const out = [
      redactUrl(`${O}/wallet/${addr}?a=${addr}#${addr}`),
      redactUrl(`${O}/pay/${addr}`),
      redactEvent({ type: 'pageview', url: `${O}/x?w=${addr}` }).url,
    ];
    for (const u of out) expect(u).not.toMatch(/r[1-9A-HJ-NP-Za-km-z]{24,34}/);
  });
});
