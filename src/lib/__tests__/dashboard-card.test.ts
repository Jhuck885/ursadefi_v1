import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8');

describe('dashboard invoice card', () => {
  const card = read('components/invoice/InvoiceCard.tsx');

  it('shows only the summary, not the payment procedure', () => {
    expect(card).not.toMatch(/ExchangePayBox/);
    expect(card).not.toMatch(/exchange-copy/);
    expect(card).not.toMatch(/destination_tag/);
  });

  it('keeps the local-only badge', () => {
    expect(card).toMatch(/<LocalOnlyBadge invoice=\{invoice\} \/>/);
  });

  it('keeps the payment procedure on the pay page and invoices view', () => {
    expect(read('app/pay/[invoiceId]/PayPageClient.tsx')).toMatch(/<ExchangePayBox/);
    expect(read('app/invoices/page.tsx')).toMatch(/<ExchangePayBox/);
  });
});
