import { describe, it, expect } from 'vitest';
import { reportExpenseRowHtml, reportInvoiceRowHtml, reportPrintHtml } from '../report-print-html';

const X = `<script>alert(1)</script>"'&`;
const SAFE = '&lt;script&gt;alert(1)&lt;/script&gt;&quot;&#39;&amp;';

describe('Reports print HTML escapes every value', () => {
  it('invoice row: id, date, client, amounts, status', () => {
    const h = reportInvoiceRowHtml({ id: X, date: X, to: X, usd: X, xrp: X, status: X });
    expect(h).not.toContain('<script>');
    expect(h).not.toMatch(/"'/);
    expect(h.split(SAFE).length - 1).toBe(6);
  });
  it('expense row: category, date, description, region, amount', () => {
    const h = reportExpenseRowHtml({ category: X, date: X, description: X, region: X, amount: X });
    expect(h).not.toContain('<script>');
    expect(h.split(SAFE).length - 1).toBe(5);
  });
  it('page: company name, EIN, year', () => {
    const h = reportPrintHtml({ year: X, companyName: X, ein: X, rowsHtml: '', expHtml: '' });
    // Only the app's own print script remains.
    expect(h.match(/<script>/g)).toHaveLength(1);
    expect(h).toContain('<script>window.onload=');
    expect(h).toContain('<p><strong>' + SAFE + '</strong><br>EIN: ' + SAFE + '</p>');
    expect(h).toContain('<title>Invoice Report ' + SAFE + '</title>');
  });
  it('plain values render exactly as before', () => {
    expect(reportInvoiceRowHtml({ id: 'INV-1', date: '10/10/2026', to: 'Acme', usd: '25.00', xrp: '17.8571', status: 'settled' })).toBe(
      '<tr><td>INV-1</td><td>10/10/2026</td><td>Acme</td><td style="text-align:right">$25.00</td><td style="text-align:right">17.8571</td><td>settled</td></tr>',
    );
    expect(reportExpenseRowHtml({ category: 'Travel', date: '2026-10-01', description: 'Taxi', region: 'US', amount: '12.50' })).toBe(
      '<tr><td>Travel</td><td>2026-10-01</td><td>Taxi</td><td>US</td><td style="text-align:right">12.50</td></tr>',
    );
    const h = reportPrintHtml({ year: 2026, companyName: 'Ursa', ein: '-', rowsHtml: '', expHtml: '' });
    expect(h).toContain('<h1>Income & Expenses - 2026</h1><p><strong>Ursa</strong><br>EIN: -</p>');
    expect(h).toContain('<tr><td colspan="6">No settled invoices</td></tr>');
    expect(h).toContain('<tr><td colspan="5">No expenses</td></tr>');
  });
});
