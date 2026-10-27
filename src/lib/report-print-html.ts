import { esc } from '@/lib/invoice-html';

/** Reports print HTML. Every interpolated value goes through esc(); markup is unchanged otherwise. */

export function reportInvoiceRowHtml(r: { id: unknown; date: unknown; to: unknown; usd: unknown; xrp: unknown; status: unknown }): string {
  return (
    '<tr>' +
    '<td>' + esc(r.id) + '</td>' +
    '<td>' + esc(r.date) + '</td>' +
    '<td>' + esc(r.to) + '</td>' +
    '<td style="text-align:right">$' + esc(r.usd) + '</td>' +
    '<td style="text-align:right">' + esc(r.xrp) + '</td>' +
    '<td>' + esc(r.status) + '</td>' +
    '</tr>'
  );
}

export function reportExpenseRowHtml(e: { category: unknown; date: unknown; description: unknown; region: unknown; amount: unknown }): string {
  return (
    '<tr><td>' +
    esc(e.category) +
    '</td><td>' +
    esc(e.date) +
    '</td><td>' +
    esc(e.description) +
    '</td><td>' +
    esc(e.region) +
    '</td><td style="text-align:right">' +
    esc(e.amount) +
    '</td></tr>'
  );
}

/** rowsHtml / expHtml must come from the row helpers above (already escaped). */
export function reportPrintHtml(p: { year: unknown; companyName: unknown; ein: unknown; rowsHtml: string; expHtml: string }): string {
  const bodyRows = p.rowsHtml || '<tr><td colspan="6">No settled invoices</td></tr>';
  return (
    '<!DOCTYPE html><html><head><title>Invoice Report ' + esc(p.year) + '</title>' +
    '<style>body{font-family:system-ui;padding:40px}table{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:24px}th,td{padding:8px;border-bottom:1px solid #eee;text-align:left}th{background:#f8f8f8}</style>' +
    '</head><body>' +
    '<h1>Income & Expenses - ' + esc(p.year) + '</h1>' +
    '<p><strong>' + esc(p.companyName) + '</strong><br>EIN: ' + esc(p.ein) + '</p>' +
    '<h2>Settled income</h2>' +
    '<table><thead><tr><th>Invoice ID</th><th>Date</th><th>Client</th><th>USD</th><th>XRP</th><th>Status</th></tr></thead>' +
    '<tbody>' + bodyRows + '</tbody></table>' +
    '<h2>Expenses (US · Europe · Japan)</h2>' +
    '<table><thead><tr><th>Category</th><th>Date</th><th>Description</th><th>Region</th><th>Amount</th></tr></thead>' +
    '<tbody>' +
    (p.expHtml || '<tr><td colspan="5">No expenses</td></tr>') +
    '</tbody></table>' +
    '<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>' +
    '</body></html>'
  );
}
