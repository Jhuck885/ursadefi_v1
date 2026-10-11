import { describe, it, expect } from 'vitest';
import { STAY_SAFE_TIPS } from '../exchange-copy';

describe('pay page Stay safe tips', () => {
  it('has the exact address-poisoning and saved-address wording', () => {
    expect(STAY_SAFE_TIPS).toEqual([
      "Copy the address and tag only from this invoice, never from your transaction history. Scammers send tiny look-alike payments hoping you'll copy their address.",
      "On Kraken and similar exchanges, add a new withdrawal address for each invoice's tag; a saved address keeps its old tag.",
    ]);
  });
});
