import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { XRP_UNAVAILABLE_MESSAGE } from '../invoice-xrp-quote';
import {
  EXCHANGE_STEPS,
  EXCHANGE_RLUSD_NOTE,
  EXCHANGE_STEPS_RLUSD_ONLY,
  EXCHANGE_RLUSD_NOTE_ONLY,
  exchangeStepsFor,
  exchangeRlusdNoteFor,
  XAMAN_NO_TAG_NOTE,
  STAY_SAFE_TIPS,
} from '../exchange-copy';

const read = (rel: string) =>
  readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8');

/** Payment-instruction patterns that must not appear when XRP is refused (network name "XRP Ledger" is OK). */
const XRP_PAYMENT_INSTRUCTION = /\bor XRP\b|XRP worth|XRP with the destination tag is also accepted|Send RLUSD \(recommended\) or XRP/;

describe('pay page RLUSD-only when XRP quote refused', () => {
  const btn = read('components/invoice/PayInvoiceButton.tsx');
  const pay = read('app/pay/[invoiceId]/PayPageClient.tsx');
  const box = read('components/invoice/ExchangePayBox.tsx');

  it('shows only RLUSD and the plain fallback line when xrpAvailable is false', () => {
    expect(btn).toContain('XRP_UNAVAILABLE_MESSAGE');
    expect(btn).toContain('data-testid="xrp-unavailable"');
    expect(btn).toMatch(/\{XRP_UNAVAILABLE_MESSAGE\}/);
    expect(XRP_UNAVAILABLE_MESSAGE).toBe(
      "XRP isn't available for this invoice right now. Pay in RLUSD.",
    );
    // Should: static RLUSD label (no single-option dropdown) when XRP unavailable
    expect(btn).toContain('data-testid="pay-asset-label"');
    expect(btn).toMatch(/offerXrp \? \([\s\S]*data-testid="pay-asset"/);
    expect(btn).toMatch(/: \(\s*<span[\s\S]*data-testid="pay-asset-label"/);
  });

  it('PayPageClient passes xrpAvailable from the pay invoice API (fail closed)', () => {
    expect(pay).toMatch(/xrpAvailable=\{view\.xrpAvailable === true\}/);
  });

  it('ExchangePayBox gets xrpAvailable and has no stray period after the Amount Copy chip', () => {
    expect(pay).toMatch(/<ExchangePayBox[\s\S]*xrpAvailable=\{view\.xrpAvailable === true\}/);
    expect(box).toMatch(/xrpAvailable = true/);
    expect(box).toMatch(/exchangeStepsFor\(offerXrp\)/);
    expect(box).toMatch(/exchangeRlusdNoteFor\(offerXrp\)/);
    expect(box).toMatch(/Amount:[\s\S]*label="amount" \/>/);
    expect(box).not.toMatch(/label="amount" \/>\./);
  });
});

describe('exchange pay-box copy: XRP offered vs RLUSD-only fallback', () => {
  it('normal state keeps XRP payment instructions', () => {
    const steps = exchangeStepsFor(true);
    const note = exchangeRlusdNoteFor(true);
    expect(steps).toBe(EXCHANGE_STEPS);
    expect(note).toBe(EXCHANGE_RLUSD_NOTE);
    expect(steps[0]).toBe(
      'Choose Withdraw / Send RLUSD (recommended) or XRP, on the XRP Ledger (XRPL) network.',
    );
    expect(steps[3]).toMatch(/or XRP worth at least that much/);
    expect(note).toMatch(/XRP with the destination tag is also accepted/);
    expect(steps.join(' ') + ' ' + note).toMatch(XRP_PAYMENT_INSTRUCTION);
  });

  it('fallback state has no XRP payment-instruction text', () => {
    const steps = exchangeStepsFor(false);
    const note = exchangeRlusdNoteFor(false);
    expect(steps).toBe(EXCHANGE_STEPS_RLUSD_ONLY);
    expect(note).toBe(EXCHANGE_RLUSD_NOTE_ONLY);
    expect(steps[0]).toBe('Choose Withdraw / Send RLUSD on the XRP Ledger (XRPL) network.');
    expect(steps[3]).toBe('Send at least the RLUSD amount shown.');
    expect(note).not.toMatch(/XRP with the destination tag is also accepted/);
    expect(note).not.toMatch(/on-ledger XRP\/USD/);
    const joined = steps.join(' ') + ' ' + note;
    expect(joined).not.toMatch(XRP_PAYMENT_INSTRUCTION);
    // Xaman + Stay safe tips must not offer XRP as a payment option either
    expect(XAMAN_NO_TAG_NOTE).not.toMatch(XRP_PAYMENT_INSTRUCTION);
    expect(STAY_SAFE_TIPS.join(' ')).not.toMatch(XRP_PAYMENT_INSTRUCTION);
  });
});
