import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (rel: string) =>
  readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8');

describe('pay page seller name fallback', () => {
  const pay = read('app/pay/[invoiceId]/PayPageClient.tsx');

  it('uses neutral Seller when payee is empty — never Ursa in invoice content', () => {
    expect(pay).not.toContain('Ursa Invoice user');
    expect(pay).toMatch(/view\.payee \|\| 'Seller'/);
    // Invoice content still may reference PoweredByUrsa footer only
    expect(pay).toContain('PoweredByUrsa');
  });

  it('privacy line uses normal wrapping; break-all/overflow-wrap:anywhere only on the id', () => {
    expect(pay).toMatch(/\[overflow-wrap:anywhere\].*\{invoiceId\}/);
    expect(pay).toMatch(/break-normal \[overflow-wrap:normal\] \[word-break:normal\]/);
    // privacy copy present
    expect(pay).toMatch(/This link is private/);
  });
});
