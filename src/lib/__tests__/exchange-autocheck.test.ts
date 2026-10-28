import { describe, it, expect, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { AUTO_CHECK_MAX, AUTO_CHECK_MS, checkMessage } from '../../components/invoice/ExchangePayBox';
import { PAY_CHECK_LIMIT } from '../auth-store';

describe('pay page automatic tag check', () => {
  it('auto checks stay inside the server rate limit (leaving room for the button)', () => {
    // Batch 2: ~every 10s, cap 15 → min(ceil(600s/10s)+1, 15) = 15 ≤ max−5 = 15
    expect(AUTO_CHECK_MS).toBe(10_000);
    expect(AUTO_CHECK_MAX).toBe(15);
    const perWindow = Math.ceil((PAY_CHECK_LIMIT.windowSec * 1000) / AUTO_CHECK_MS) + 1;
    expect(Math.min(perWindow, AUTO_CHECK_MAX)).toBeLessThanOrEqual(PAY_CHECK_LIMIT.max - 5);
  });
  it('underpay shows received X, short $Y (XRP at the ledger price; RLUSD)', () => {
    expect(checkMessage({ reason: 'underpaid', shortfall: { asset: 'XRP', received: '18.035700', receivedUsd: 25.24, shortUsd: 0.01, price: 1.4 } }))
      .toBe("Received 18.035700 XRP (worth $25.24 at the on-ledger price of $1.4000 when it was validated), short $0.01. Underpayments aren't counted as paid; contact the invoice sender to settle the difference.");
    expect(checkMessage({ reason: 'underpaid', shortfall: { asset: 'RLUSD', received: '25.00', receivedUsd: 25, shortUsd: 0.25 } })).toMatch(/^Received 25.00 RLUSD, short \$0.25\./);
  });
  it('pending XRP pricing and nothing found say it keeps checking; never "mark as paid"', () => {
    expect(checkMessage({ reason: "XRP payment found; its ledger price is not available yet, will retry" })).toMatch(/keeps checking automatically/);
    expect(checkMessage({ reason: 'no payment with this destination tag yet' })).toMatch(/keeps checking automatically/);
    for (const r of ['underpaid', 'x', 'only RLUSD or XRP payments are accepted']) expect(checkMessage({ reason: r })).not.toMatch(/by hand|mark/i);
  });
  it('thin market: pending, keeps checking, recommends RLUSD', () => {
    expect(checkMessage({ reason: 'XRP payment found; the XRP market was too thin at that moment to value it automatically, will retry' })).toMatch(/keeps checking.*RLUSD \(recommended\)/);
  });
  it('after auto-check cap: tell them to press Check for payment (no forever claim)', () => {
    const none = checkMessage({ reason: 'no payment with this destination tag yet' }, { autoChecking: false });
    expect(none).toMatch(/Press Check for payment to look again/);
    expect(none).not.toMatch(/keeps checking/);
    const price = checkMessage(
      { reason: 'XRP payment found; its ledger price is not available yet, will retry' },
      { autoChecking: false },
    );
    expect(price).toMatch(/Press Check for payment to look again/);
    expect(price).not.toMatch(/keeps checking/);
    const thin = checkMessage(
      { reason: 'XRP payment found; the XRP market was too thin at that moment to value it automatically, will retry' },
      { autoChecking: false },
    );
    expect(thin).toMatch(/Press Check for payment to look again/);
    expect(thin).toMatch(/RLUSD \(recommended\)/);
    expect(thin).not.toMatch(/keeps checking/);
  });
});
