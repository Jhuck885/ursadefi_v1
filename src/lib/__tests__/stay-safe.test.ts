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
