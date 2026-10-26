import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PayStatusChip, { PayClosedNote } from './PayStatusChip';
import { statusChip } from '@/lib/format-display';

describe('pay page status chip', () => {
  it('renders "Paid" in the success tone for paid_fee_due', () => {
    const html = renderToStaticMarkup(<PayStatusChip status="paid_fee_due" />);
    expect(html).toContain('chip chip--success');
    expect(html).toContain('>Paid<');
    expect(html).not.toContain('Fee due');
    expect(statusChip('paid_fee_due').label).toBe('Fee due'); // owner card unchanged
  });
  it('still shows Sent before payment', () => {
    expect(renderToStaticMarkup(<PayStatusChip status="sent" />)).toContain('>Sent<');
  });
  it('says "has been paid" for every payer-paid status', () => {
    for (const s of ['paid_fee_due', 'paid', 'activated', 'settled', 'minted', 'burned']) {
      const html = renderToStaticMarkup(<PayClosedNote status={s} />);
      expect(html).toContain('This invoice has been paid.');
      expect(html).not.toContain('not open for payment');
    }
  });
  it('keeps the old line for other non-open states', () => {
    for (const s of ['draft', 'cancelled', undefined]) {
      expect(renderToStaticMarkup(<PayClosedNote status={s} />)).toContain('This invoice is not open for payment.');
    }
  });
});
