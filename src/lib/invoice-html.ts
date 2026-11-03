// Builds the printable invoice HTML. Pure: no DOM, no network, so it can be tested and sampled.
import type { Invoice } from '@/types';
import { isValidClassicAddress } from 'ripple-address-codec';
import { PLATFORM_FEE_PERCENT_LABEL, LATE_FEE_MONTHLY_PERCENT_LABEL } from '@/lib/constants';
import { EXCHANGE_TAG_LABEL, XAMAN_NO_TAG_NOTE, EXCHANGE_NO_TAG_NOTE, EXCHANGE_STEPS, EXCHANGE_STEPS_TITLE, EXCHANGE_TAG_HINT, EXCHANGE_RLUSD_NOTE } from '@/lib/exchange-copy';

export const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const SAFE_LOGO = /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/;
/** Common 1×1 transparent PNG / GIF stubs. Never render as seller logo (app P0-3). */
const TINY_LOGO = /iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB|R0lGODlhAQABAI/i;
export const isSafeLogo = (v: unknown): v is string =>
  typeof v === 'string' && v.length < 1_000_000 && SAFE_LOGO.test(v);
/** Pay / invoice render: reject 1×1 stubs so the bold payee name shows instead. */
export const isRenderableIssuerLogo = (v: unknown): v is string =>
  isSafeLogo(v) && !TINY_LOGO.test(v) && ((v.split(',')[1] || '').length >= 64);

export interface InvoiceHtmlInput {
  invoice: Invoice;
  cleanId: string;
  companyName: string;
  companyTagline: string;
  companyAddress: string;
  companyCity: string;
  companyCountry: string;
  companyPhone: string;
  companyEmail: string;
  companyWebsite: string;
  companyEin: string;
  /** Issuer logo (uploaded data:image URL only). '' = none: header shows the bold business name alone. */
  companyLogoSrc: string;
  /** Ursa Invoice footer mark: transparent PNG, black bear lines. */
  footerMarkSrc: string;
  subtotal: number;
  platformFee: number;
  total: number;
  xrpFixed: string;
  qrDataUrl: string;
  autoPrint?: boolean;
}

export function buildInvoiceHtml(v: InvoiceHtmlInput): string {
  const { invoice, cleanId, companyName, companyTagline, companyAddress, companyCity, companyCountry, companyPhone, companyEmail, companyWebsite, companyEin, companyLogoSrc, footerMarkSrc, subtotal, platformFee, total, xrpFixed, qrDataUrl, autoPrint = true } = v;
  const logoSrc = isRenderableIssuerLogo(companyLogoSrc) ? companyLogoSrc : '';
  const tag = Number(invoice.destination_tag);
  const tagOk = Number.isInteger(tag) && tag >= 1 && tag <= 4294967295;
  const receiver = String(invoice.receiver || '');
  const recvOk = isValidClassicAddress(receiver);
  const isPreview = String(invoice.id || '').startsWith('PREVIEW-');
  const companyLines = [
    companyTagline ? `<p>${esc(companyTagline)}</p>` : '',
    companyAddress ? `<p>${esc(companyAddress)}</p>` : '',
    companyCity ? `<p>${esc(companyCity)}</p>` : '',
    companyCountry ? `<p>${esc(companyCountry)}</p>` : '',
    companyPhone ? `<p>Phone: ${esc(companyPhone)}</p>` : '',
    companyEmail ? `<p>${esc(companyEmail)}</p>` : '',
    companyWebsite ? `<p>${esc(companyWebsite)}</p>` : '',
    companyEin ? `<p>EIN: ${esc(companyEin)}</p>` : '',
  ]
    .filter(Boolean)
    .join('');

  const logoHtml = logoSrc
    ? `<img src="${esc(logoSrc)}" alt="${esc(companyName)} logo" class="company-logo" />`
    : '';

  const invDate = invoice.created_at
    ? new Date(invoice.created_at).toLocaleDateString('en-US', {
        month: 'numeric',
        day: 'numeric',
        year: '2-digit',
      })
    : new Date().toLocaleDateString('en-US', {
        month: 'numeric',
        day: 'numeric',
        year: '2-digit',
      });

  const serviceDesc =
    invoice.description ||
    invoice.items?.[0]?.desc ||
    'Professional services';

  return `<!DOCTYPE html>
<html>
<head>
<title>Invoice #${esc(cleanId)}</title>
<meta charset="utf-8">
<style>
  @page { size: letter; margin: 0.4in; }
  * { box-sizing: border-box; }
  html, body { height: auto; }
  body {
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    margin: 0;
    padding: 0.35in 0.5in;
    color: #111;
    line-height: 1.3;
    font-size: 12px;
  }
  img { max-width: 100%; height: auto; }
  .company-logo {
    display: block;
    height: auto !important;
    width: auto !important;
    max-height: 64px !important;
    max-width: 200px !important;
    object-fit: contain;
    margin: 0 0 6px 0;
  }
  .footer-logo {
    display: block;
    height: 16px !important;
    width: auto !important;
    max-height: 16px !important;
    max-width: 48px !important;
    object-fit: contain;
    margin: 0;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2px solid #111;
    padding-bottom: 8px;
    margin-bottom: 14px;
  }
  .company-info h1 {
    margin: 0 0 2px 0;
    font-size: 16px;
    font-weight: 700;
    letter-spacing: -0.3px;
  }
  .company-info p { margin: 0; font-size: 10px; color: #444; }
  .invoice-title { text-align: right; }
  .invoice-title h1 {
    margin: 0;
    color: #0D9488;
    font-size: 24px;
    font-weight: 800;
    letter-spacing: 2px;
  }
  .invoice-meta { text-align: right; margin-top: 4px; font-size: 11px; }
  .sections {
    display: flex;
    justify-content: space-between;
    margin-bottom: 12px;
    gap: 24px;
  }
  .section { width: 48%; }
  .section strong {
    display: block;
    font-size: 10px;
    color: #555;
    margin-bottom: 2px;
    letter-spacing: 0.4px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 8px 0 4px;
    font-size: 11.5px;
  }
  th {
    text-align: left;
    padding: 5px 0 4px;
    border-bottom: 2px solid #0D9488;
    font-weight: 600;
    font-size: 10px;
    color: #333;
  }
  th.right { text-align: right; }
  td { padding: 5px 0; border-bottom: 1px solid #ddd; vertical-align: top; }
  td.right { text-align: right; }
  .muted { color: #555; font-size: 10.5px; }
  .total-row { border-top: 2px solid #0D9488; font-weight: 700; }
  .total-row strong { color: #0F766E; }
  .total-row td { padding-top: 6px; border-bottom: none; }
  .payment-line { margin-top: 10px; font-size: 11px; }
  .exchange-box { margin-top: 8px; padding: 6px 8px; border: 1px solid #0D9488; border-left: 4px solid #0D9488; background: #F0FDFA; border-radius: 6px; font-size: 9.5px; color: #333; page-break-inside: avoid; }
  .exchange-box > strong { color: #0F766E; }
  .tag-value { color: #0F766E; font-weight: 700; }
  @media print { .exchange-box, .invoice-title h1, th, .total-row { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  .exchange-box .xaman-note { color: #047857; margin-bottom: 4px; }
  .exchange-box .proc-label { color: #555; margin-top: 4px; }
  .exchange-box .proc-value { font-size: 11px; }
  .exchange-box .tag-big { font-size: 14px; font-weight: 700; color: #0F766E; }
  .exchange-box .warn { color: #B45309; margin-top: 3px; }
  .mono { font-family: monospace; }
  .copy-btn { margin-left: 6px; font-size: 9px; padding: 1px 8px; border: 1px solid #0D9488; color: #0F766E; background: #fff; border-radius: 999px; cursor: pointer; }
  .preview-note { margin-top: 8px; padding: 4px 8px; border: 1px dashed #B45309; color: #B45309; font-size: 10px; text-align: center; }
  @media print { .copy-btn { display: none !important; } }
  .exchange-box ol { margin: 3px 0 3px 16px; padding: 0; }
  .qr-section { margin-top: 12px; text-align: center; page-break-inside: avoid; }
  .qr-section img {
    width: 120px !important;
    height: 120px !important;
    border: 1px solid #ddd;
    padding: 3px;
    background: white;
  }
  .footer-text {
    margin-top: 14px;
    font-size: 10px;
    color: #444;
    line-height: 1.4;
    page-break-inside: avoid;
  }
  .footer-brand {
    text-align: center;
    display: flex; flex-direction: row; justify-content: center; align-items: center;
    gap: 8px;
    margin-top: 16px;
    font-size: 11px;
    font-weight: 500;
    color: #5D6B7E;
    page-break-inside: avoid;
  }
  .footer-brand .powered { font-size: 11px; color: #5D6B7E; margin: 0; }
  @media print {
    body { padding: 0.25in 0.35in; }
    .company-logo {
      height: auto !important;
      max-height: 64px !important;
      max-width: 200px !important;
    }
    .footer-logo {
      height: 16px !important;
      max-height: 20px !important;
      max-width: 64px !important;
    }
  }
</style>
</head>
<body>
<div class="header">
  <div class="company-info">
    ${logoHtml}
    <h1>${esc(companyName)}</h1>
    ${companyLines}
  </div>
  <div class="invoice-title">
    <h1>INVOICE</h1>
    <div class="invoice-meta">
      <div><strong>INVOICE:</strong> #${esc(cleanId)}</div>
      <div><strong>DATE:</strong> ${esc(invDate)}</div>
    </div>
  </div>
</div>

<div class="sections">
  <div class="section">
    <strong>TO:</strong>
    <div style="margin-top:2px; line-height:1.3;">
      ${esc(invoice.to || 'Client Name')}<br>
      ${esc(invoice.clientAddress || '')}<br>
      ${esc(invoice.clientCityState || '')}<br>
      United States
    </div>
  </div>
  <div class="section" style="text-align:right;">
    <strong>FOR:</strong>
    <div style="margin-top:2px; line-height:1.3;">
      ${esc(serviceDesc)}<br>
      XRPL settlement via Ursa Invoice
    </div>
  </div>
</div>

<table>
  <thead>
    <tr>
      <th>DESCRIPTION</th>
      <th class="right" style="width: 70px;">QTY</th>
      <th class="right" style="width: 70px;">RATE</th>
      <th class="right" style="width: 90px;">AMOUNT</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>${esc(serviceDesc)}</td>
      <td class="right">1</td>
      <td class="right">$${subtotal.toFixed(2)}</td>
      <td class="right">$${subtotal.toFixed(2)}</td>
    </tr>
    <tr>
      <td>
        Ursa Invoice platform fee
        <div class="muted">${PLATFORM_FEE_PERCENT_LABEL} of services — processing & XRPL settlement</div>
      </td>
      <td class="right">1</td>
      <td class="right">$${platformFee.toFixed(2)}</td>
      <td class="right">$${platformFee.toFixed(2)}</td>
    </tr>
  </tbody>
  <tfoot>
    <tr>
      <td colspan="3" style="text-align:right; padding-right:8px;" class="muted">Subtotal (services)</td>
      <td class="right muted">$${subtotal.toFixed(2)}</td>
    </tr>
    <tr>
      <td colspan="3" style="text-align:right; padding-right:8px;" class="muted">Platform fee</td>
      <td class="right muted">$${platformFee.toFixed(2)}</td>
    </tr>
    <tr class="total-row">
      <td colspan="3" style="text-align:right; padding-right:8px;"><strong>TOTAL DUE</strong></td>
      <td class="right" style="font-size:13px;"><strong>$${total.toFixed(2)}</strong></td>
    </tr>
  </tfoot>
</table>

${isPreview ? '' : `<div class="payment-line">
  <strong>Pay ${esc(Number(total).toFixed(2))} RLUSD</strong> to wallet:
  <span style="font-family:monospace; font-size:10px;">${esc(invoice.receiver || '')}</span>
  ${tagOk ? `<br><strong>Destination tag:</strong> <span class="tag-value" style="font-family:monospace; font-size:12px;">${esc(tag)}</span>
  <span class="muted"> ${esc(EXCHANGE_TAG_HINT)}</span>` : ''}
</div>`}
${isPreview || !qrDataUrl ? '' : `<div class="qr-section">
  <img src="${esc(qrDataUrl)}" alt="RLUSD payment QR code" width="120" height="120" />
  <p style="margin: 4px 0 0; font-size:9.5px; color:#555;">
    Scan with Xaman to pay ${esc(Number(total).toFixed(2))} RLUSD (recommended) to the address and tag above • Invoice #${esc(cleanId)}<br>
    Other wallets and exchanges: send RLUSD, or XRP worth at least $${esc(Number(total).toFixed(2))} at the on-ledger price when it's validated, with destination tag ${tagOk ? esc(tag) : 'shown above'}. Matched automatically.
  </p>
</div>`}

${isPreview ? `<div class="preview-note">PREVIEW: not payable. No QR code or payment details are shown on a preview. Create the invoice to get its payment details.</div>` : ''}
${recvOk && !isPreview ? `<div class="exchange-box" data-testid="pay-procedure">
  <div class="xaman-note">${esc(XAMAN_NO_TAG_NOTE)}</div>
  <div class="proc-label">Receiving address</div>
  <div class="proc-value mono">${esc(receiver)} <button type="button" class="copy-btn" data-copy="${esc(receiver)}">Copy</button></div>
  <div class="proc-label">${esc(EXCHANGE_TAG_LABEL)}</div>
  ${tagOk
    ? `<div class="proc-value mono tag-big">${esc(tag)} <button type="button" class="copy-btn" data-copy="${esc(tag)}">Copy</button></div>`
    : `<div class="proc-value muted">Assigned when the invoice is created.</div>`}
  <div class="muted">${esc(EXCHANGE_TAG_HINT)}</div>
  <strong>${esc(EXCHANGE_STEPS_TITLE)}</strong>
  <ol>${EXCHANGE_STEPS.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
  <div class="warn">${esc(EXCHANGE_NO_TAG_NOTE)}</div>
  <div class="muted">${esc(EXCHANGE_RLUSD_NOTE)} Amount: <span class="mono">${esc(Number(total).toFixed(2))} RLUSD</span>.</div>
</div>` : ''}
<script>
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('.copy-btn') : null;
    if (!b) return;
    var v = b.getAttribute('data-copy') || '';
    var done = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1500); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(done, function () {});
  });
</script>

<div class="footer-text">
  Make all checks payable to ${esc(companyName)}.
  Total due in 15 days. Overdue accounts subject to a service charge of ${LATE_FEE_MONTHLY_PERCENT_LABEL} per month.<br>
  The ${PLATFORM_FEE_PERCENT_LABEL} platform fee is collected by Ursa Invoice. Client payments go wallet to wallet on the XRP Ledger. Ursa Invoice doesn&apos;t receive your keys.<br>
  <strong>THANK YOU FOR YOUR BUSINESS!</strong>
</div>

<div class="footer-brand">
  <img src="${esc(footerMarkSrc)}" alt="" class="footer-logo" />
  <div class="powered">Powered By Ursa</div>
</div>

${autoPrint ? `<script>
  window.onload = function() {
    setTimeout(function() { window.print(); }, 400);
  };
</script>` : ''}
</body>
</html>`;
}
