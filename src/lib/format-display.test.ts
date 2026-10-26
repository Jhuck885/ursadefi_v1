import { describe, it, expect } from 'vitest';
import { fmtUsd, fmtApprox, shortAddress, statusChip, payerStatusChip, fmtUsdPrice } from './format-display';

describe('display formatting (rev2 §0.1/§0.2)', () => {
  it('formats USD with separators and 2 decimals', () => {
    expect(fmtUsd(1500)).toBe('$1,500.00');
    expect(fmtUsd(656.5)).toBe('$656.50');
    expect(fmtUsd(100000)).toBe('$100,000.00');
    expect(fmtUsd('2424')).toBe('$2,424.00');
    expect(fmtUsd(null)).toBe('—');
  });
  it('formats approximate crypto, never 0.00 for small values', () => {
    expect(fmtApprox(606)).toBe('606.00');
    expect(fmtApprox(40)).toBe('40.00');
    expect(fmtApprox(0.001)).toBe('0.0010');
    expect(fmtApprox(0.00456)).toBe('0.0046');
    expect(fmtApprox(undefined)).toBe('—');
  });
  it('truncates addresses in the middle', () => {
    expect(shortAddress('rEXAMPLE0WALLET0ADDRESS0000000000')).toBe('rEXAMP…0000');
  });
  it('uses sentence-case chips', () => {
    expect(statusChip('draft')).toEqual({ label: 'Draft', tone: 'neutral' });
    expect(statusChip('sent')).toEqual({ label: 'Sent', tone: 'info' });
    expect(statusChip('overdue').tone).toBe('danger');
    expect(statusChip('paid_fee_due')).toEqual({ label: 'Fee due', tone: 'warning' });
    expect(statusChip('settled')).toEqual({ label: 'Settled', tone: 'success' });
    expect(statusChip('weird_state').label).toBe('Weird state');
  });
  it('keeps owner-side chips exactly as before (labels now built from statusLabel)', () => {
    // Frozen copy of the 4fc5fcf owner mapping.
    const before: Record<string, [string, string]> = {
      draft: ['Draft', 'neutral'], sent: ['Sent', 'info'], overdue: ['Overdue', 'danger'],
      paid_fee_due: ['Fee due', 'warning'], paid: ['Fee due', 'warning'], activated: ['Fee due', 'warning'],
      settled: ['Settled', 'success'], minted: ['Minted', 'accent'], burned: ['Burned', 'neutral'],
      weird_state: ['Weird state', 'neutral'], SENT: ['Sent', 'info'], '': ['Draft', 'neutral'],
    };
    for (const [s, [label, tone]] of Object.entries(before)) expect(statusChip(s)).toEqual({ label, tone });
    expect(statusChip(undefined)).toEqual({ label: 'Draft', tone: 'neutral' });
  });
  it('shows Paid (success) to the payer once the client has paid', () => {
    for (const s of ['paid_fee_due', 'paid', 'activated', 'settled', 'minted', 'burned']) expect(payerStatusChip(s)).toEqual({ label: 'Paid', tone: 'success' });
    expect(payerStatusChip('sent')).toEqual({ label: 'Sent', tone: 'info' });
    expect(payerStatusChip('overdue')).toEqual({ label: 'Overdue', tone: 'danger' });
  });
  it('shows sub-$1 prices with 4 decimals and $1+ with 2', () => {
    expect(fmtUsdPrice(0.5123)).toBe('$0.5123');
    expect(fmtUsdPrice(0.99994)).toBe('$0.9999');
    expect(fmtUsdPrice(1)).toBe('$1.00');
    expect(fmtUsdPrice(2.5)).toBe('$2.50');
    expect(fmtUsdPrice(100000)).toBe('$100,000.00');
    expect(fmtUsdPrice(0)).toBe('$0.00');
    expect(fmtUsdPrice(null)).toBe('—');
  });
});
