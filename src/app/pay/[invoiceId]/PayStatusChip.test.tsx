import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PayStatusChip from './PayStatusChip';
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
});
