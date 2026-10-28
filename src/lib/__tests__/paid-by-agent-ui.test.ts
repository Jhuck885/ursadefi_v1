import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8');

describe('paid-by-agent UI honors API payer', () => {
  const pay = read('app/pay/[invoiceId]/PayPageClient.tsx');
  const box = read('components/invoice/ExchangePayBox.tsx');
  const card = read('components/invoice/InvoiceCard.tsx');

  it('ExchangePayBox passes check response payer to onPaid (not a hardcoded agent)', () => {
    expect(box).toMatch(/d\.payer === 'agent' \|\| d\.payer === 'human'/);
    expect(box).toMatch(/onPaidRef\.current\?\.\(p\)/);
    expect(box).not.toMatch(/onPaidRef\.current\?\.\(\)/);
  });

  it('PayPageClient sets paidBy from check payer, never hardcodes agent on success', () => {
    expect(pay).toMatch(/onPaid=\{\(payer\) =>/);
    expect(pay).toMatch(/const paidBy = payer === 'agent' \|\| payer === 'human' \? payer : 'human'/);
    expect(pay).not.toMatch(/paidBy:\s*'agent'/);
  });

  it('agent banner and Agent pill only render when paidBy\/payer is agent', () => {
    expect(card).toMatch(/invoice\.payer === 'agent'/);
    expect(card).toMatch(/data-testid="paid-by-agent-banner"/);
    expect(pay).toMatch(/view\.paidBy === 'agent'/);
    expect(pay).toMatch(/data-testid="paid-by-agent"/);
    expect(pay).toMatch(/data-testid="agent-chip"/);
    // Human thank-you path exists and is gated off agent
    expect(pay).toMatch(/paid && view\.paidBy !== 'agent'/);
  });

  it('human-paid path shows no agent banner or Agent pill (source contract)', () => {
    // Banner/pill are strictly === 'agent'; a human paidBy cannot match those branches.
    expect(pay).toMatch(/\{view\.paidBy === 'agent' && \(/);
    expect(pay).toMatch(/\{paid && view\.paidBy === 'agent' && \(/);
    expect(card).toMatch(/\(invoice\.payer === 'agent' \|\| \(invoice as \{ paidBy\?: string \}\)\.paidBy === 'agent'\) && \(/);
  });
});
