import { describe, it, expect } from 'vitest';
import { STAY_SAFE_TIPS } from '../exchange-copy';

describe('pay page Stay safe tips', () => {
  it('has the exact address-poisoning and saved-address wording', () => {
    expect(STAY_SAFE_TIPS).toEqual([
      "Copy the address and tag only from this invoice, never from your transaction history. Scammers send tiny look-alike payments hoping you'll copy their address.",
      'If your exchange saves withdrawal addresses, check that the destination tag matches this invoice before you send. A saved address may keep an older tag.',
    ]);
  });
});

import { isFeeWaived } from '../invoice-status';
describe('isFeeWaived', () => {
  it('only when fee_waived_at is set and there is no fee tx', () => {
    expect(isFeeWaived({ fee_waived_at: '2026-10-10T00:00:00Z', fee_tx_hash: null })).toBe(true);
    expect(isFeeWaived({ fee_waived_at: '2026-10-10T00:00:00Z', fee_tx_hash: 'AB' })).toBe(false);
    expect(isFeeWaived({ fee_waived_at: null })).toBe(false);
    expect(isFeeWaived(null)).toBe(false);
  });
});

import { EXCHANGE_RLUSD_NOTE, EXCHANGE_STEPS } from '../exchange-copy';
import { FAQ } from '../site-copy';
describe('exchange path copy: RLUSD recommended, XRP valued at the ledger price, no manual marking', () => {
  it('exchange note and steps say RLUSD, not XRP', () => {
    expect(EXCHANGE_RLUSD_NOTE).toMatch(/RLUSD is recommended/);
    expect(EXCHANGE_RLUSD_NOTE).toMatch(/on-ledger XRP\/USD price at the moment your payment is validated/);
    expect(EXCHANGE_RLUSD_NOTE).not.toMatch(/by hand|isn't matched/);
    expect(EXCHANGE_STEPS[0]).toBe('Choose Withdraw / Send RLUSD (recommended) or XRP, on the XRP Ledger (XRPL) network.');
    expect(EXCHANGE_STEPS.join(' ')).not.toMatch(/Send XRP|XRP amount/);
  });
  it('FAQ destination-tag answer: RLUSD recommended, XRP auto-valued, no manual marking', () => {
    const f = FAQ.find((x) => x.lead.includes('destination tag for exchange payments'))!;
    expect(f.rest).toContain('RLUSD is recommended for exchange payments');
    expect(f.rest).toContain('marks the invoice paid automatically');
    expect(f.rest).not.toMatch(/by hand/);
    expect(f.rest).not.toMatch(/send(s)? at least the XRP amount|typically send only XRP/);
  });
});
