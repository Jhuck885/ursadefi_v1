'use client';
import { Invoice } from '@/types';
import { calcPlatformFee } from '@/lib/constants';
import { buildInvoiceHtml } from '@/lib/invoice-html';
import { resolveIssuerLogo, tintMark } from '@/lib/invoice-logo';
import { api } from '@/lib/data-client';

interface CompanyProfile {
  username?: string;
  companyName?: string;
  website?: string;
  phone?: string;
  email?: string;
  address?: string;
  cityStateZip?: string;
  country?: string;
  ein?: string;
  tagline?: string;
  logoDataUrl?: string;
}

interface Props {
  invoice: Invoice;
  compact?: boolean;
  mode?: 'open' | 'reminder' | 'full';
}

function loadCompanyProfile(): CompanyProfile {
  try {
    const raw = localStorage.getItem('ursadefi_company_profile');
    if (raw) return JSON.parse(raw);
  } catch {}
  return {};
}

function resolveFeeBreakdown(invoice: Invoice) {
  const subtotal =
    typeof invoice.subtotal === 'number' && invoice.subtotal > 0
      ? invoice.subtotal
      : Number(invoice.items?.[0]?.price) || Number(invoice.total) || 0;

  const platformFee =
    typeof invoice.platformFee === 'number' && invoice.platformFee >= 0
      ? invoice.platformFee
      : calcPlatformFee(subtotal);

  const total =
    typeof invoice.total === 'number' && invoice.total > 0
      ? invoice.total
      : parseFloat((subtotal + platformFee).toFixed(2));

  return { subtotal, platformFee, total };
}

export function buildPaymentUri(invoice: Invoice): string {
  const receiver = (invoice.receiver || '').trim();
  const amount = Number(invoice.xrpAmount || 0).toFixed(6);
  // dt is the XRPL DestinationTag (integer). Use the invoice's 0008 tag; never the invoice id.
  const tag = Number(invoice.destination_tag);
  const dt = Number.isInteger(tag) && tag >= 1 && tag <= 4294967295 ? `&dt=${tag}` : '';
  const frozen = (invoice as any).paymentUri as string | undefined;
  // Older cached URIs put the invoice id in dt; reuse a frozen URI only if its dt is the real tag.
  if (frozen && frozen.startsWith('xrp:') && (dt ? frozen.endsWith(dt) : !/[?&]dt=/.test(frozen))) return frozen;
  return `xrp:${receiver}?amount=${amount}${dt}`;
}

async function withServerTag(inv: Invoice): Promise<Invoice> {
  const t = Number(inv.destination_tag);
  if (Number.isInteger(t) && t >= 1 && t <= 4294967295 && inv.receiver) return inv;
  if (!inv.id || String(inv.id).startsWith('PREVIEW-')) return inv;
  try {
    const rows = (await api.listInvoices()).data;
    const row = Array.isArray(rows) ? rows.find((r: any) => r?.id === inv.id) : null;
    if (!row) return inv;
    return { ...inv, destination_tag: row.destination_tag ?? inv.destination_tag ?? null, receiver: inv.receiver || row.receiver || '' };
  } catch {
    return inv;
  }
}

export default function BrowserInvoicePDF({
  invoice,
  compact = false,
  mode,
}: Props) {
  const resolvedMode: 'open' | 'reminder' | 'full' =
    mode || (compact ? 'reminder' : 'full');

  const openPDF = async () => {
    const win = window.open('', '_blank');
    if (!win) {
      alert('Pop-up blocked — allow for PDF');
      return;
    }
    win.opener = null;

    // The client copy (local state / form) may predate 0008 or the server row: fill the
    // destination tag and receiving address from the owner's server row when missing.
    invoice = await withServerTag(invoice);
    const profile = loadCompanyProfile();
    const { subtotal, platformFee, total } = resolveFeeBreakdown(invoice);

    const companyName = profile.companyName || invoice.from || 'Your Company';
    const companyTagline = profile.tagline || invoice.companyTagline || '';
    const companyAddress = profile.address || invoice.companyAddress || '';
    const companyCity = profile.cityStateZip || '';
    const companyCountry = profile.country || 'United States';
    const companyPhone = profile.phone || invoice.companyPhone || '';
    const companyEmail = profile.email || '';
    const companyWebsite = profile.website || '';
    const companyEin = profile.ein || '';

    const cleanId = String(invoice.id || '').replace(/^PREVIEW-/, '');
    const xrpFixed = Number(invoice.xrpAmount || 0).toFixed(6);
    const paymentUri = buildPaymentUri(invoice);

    let qrDataUrl = '';
    try {
      const qrApiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&ecc=M&margin=4&data=${encodeURIComponent(paymentUri)}`;
      const response = await fetch(qrApiUrl);
      const blob = await response.blob();
      qrDataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.readAsDataURL(blob);
      });
    } catch (err) {
      console.error('QR generation failed', err);
      qrDataUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(paymentUri)}`;
    }

    try {
      const existing: any[] = JSON.parse(localStorage.getItem('invoices') || '[]');
      const next = existing.map((i) =>
        i.id === invoice.id
          ? {
              ...i,
              paymentUri,
              xrpAmount: Number(xrpFixed),
              subtotal,
              platformFee,
              total,
            }
          : i
      );
      if (!existing.find((i) => i.id === invoice.id)) {
        next.unshift({
          ...invoice,
          paymentUri,
          xrpAmount: Number(xrpFixed),
          subtotal,
          platformFee,
          total,
        });
      }
      localStorage.setItem('invoices', JSON.stringify(next));
    } catch {}

    const companyLogoSrc = await resolveIssuerLogo(profile.logoDataUrl);
    const footerMarkSrc = (await tintMark('#000000')) || `${window.location.origin}/ursa-mark.png`;
    const html = buildInvoiceHtml({
      invoice, cleanId, companyName, companyTagline, companyAddress, companyCity, companyCountry,
      companyPhone, companyEmail, companyWebsite, companyEin, companyLogoSrc, footerMarkSrc,
      subtotal, platformFee, total, xrpFixed, qrDataUrl,
    });

    win.document.write(html);
    win.document.close();

    if (resolvedMode === 'open') return;

    setTimeout(() => {
      const subject =
        resolvedMode === 'reminder'
          ? `Payment reminder — Invoice #${cleanId}`
          : `Invoice #${cleanId}`;
      const body =
        resolvedMode === 'reminder'
          ? `Hi,%0A%0AThis is a friendly reminder that invoice #${cleanId} is still outstanding.%0A%0AAmount due: $${total.toFixed(2)} (services $${subtotal.toFixed(2)} + platform fee $${platformFee.toFixed(2)}; ≈ ${xrpFixed} XRP).%0A%0APlease find the invoice via the print window. Pay with Xaman when ready.%0A%0AThank you,%0A${encodeURIComponent(companyName)}`
          : `Please find invoice #${cleanId} via UrsaDeFi (XRPL). Total due $${total.toFixed(2)} (includes transparent platform fee). Pay ${xrpFixed} XRP with Xaman.`;
      window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${body}`;
    }, 2200);
  };

  if (resolvedMode === 'open') {
    return (
      <button
        onClick={openPDF}
        className="px-4 py-1.5 text-xs font-medium border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] rounded-full transition"
      >
        Open PDF
      </button>
    );
  }

  if (resolvedMode === 'reminder' || compact) {
    return (
      <button
        onClick={openPDF}
        className="px-4 py-1.5 text-xs font-medium border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] rounded-full transition"
      >
        Send Reminder
      </button>
    );
  }

  return (
    <button
      onClick={openPDF}
      className="w-full py-3.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white font-semibold rounded-full transition"
    >
      Save & Send Invoice
    </button>
  );
}
