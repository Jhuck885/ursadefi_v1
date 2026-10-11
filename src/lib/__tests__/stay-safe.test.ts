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
describe('exchange path copy is RLUSD-only', () => {
  it('exchange note and steps say RLUSD, not XRP', () => {
    expect(EXCHANGE_RLUSD_NOTE).toMatch(/must be in RLUSD/);
    expect(EXCHANGE_STEPS[0]).toBe('Choose Withdraw / Send RLUSD, on the XRP Ledger (XRPL) network.');
    expect(EXCHANGE_STEPS.join(' ')).not.toMatch(/Send XRP|XRP amount/);
  });
  it('FAQ destination-tag answer says exchange payments must be in RLUSD', () => {
    const f = FAQ.find((x) => x.lead.includes('destination tag for exchange payments'))!;
    expect(f.rest).toContain('Exchange payments must be in RLUSD');
    expect(f.rest).not.toMatch(/send(s)? at least the XRP amount|typically send only XRP/);
  });
});
