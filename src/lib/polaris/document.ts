import { PDFDocument } from 'pdf-lib';
import { MAX_DOCUMENT_BYTES, MAX_PDF_PAGES } from './demo-public';
import { isMinorUnit, type LineItem } from './money';
import type { InvoiceBody } from './types';

const MARK_BEGIN = 'POLARIS-INVOICE-BEGIN';
const MARK_END = 'POLARIS-INVOICE-END';

export type ExtractedInvoice = InvoiceBody & {
  flags: string[];
  truncated: boolean;
};

/** Best-effort raw-byte heuristic. Returns 0 when the catalog is compressed or unreadable. */
export function pdfPageCount(bytes: Uint8Array): number {
  const text = new TextDecoder('latin1').decode(bytes);
  const pageObjects = text.match(/\/Type\s*\/Page(?!s)/g);
  const counts = [...text.matchAll(/\/Count\s+(\d+)/g)].map((match) => Number(match[1]));
  const fromObjects = pageObjects?.length ?? 0;
  const fromCount = counts.length > 0 ? Math.max(...counts) : 0;
  return Math.max(fromObjects, fromCount);
}

/**
 * Resolves PDF page count with a real parser, then the raw-byte heuristic.
 * Returns null when the count is indeterminate so callers can fail closed.
 */
export async function resolvePdfPageCount(bytes: Uint8Array): Promise<number | null> {
  try {
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const parsed = pdf.getPageCount();
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  } catch {
    // Fall through to the raw-byte heuristic, then fail closed if still unknown.
  }
  const heuristic = pdfPageCount(bytes);
  return heuristic > 0 ? heuristic : null;
}

export function normalizeInvoiceNumber(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizePayout(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

function readLine(value: unknown): LineItem | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const line = value as Record<string, unknown>;
  if (typeof line.description !== 'string' || line.description.trim() === '') return null;
  if (!isMinorUnit(line.qty) || !isMinorUnit(line.unit_price_minor) || !isMinorUnit(line.amount_minor)) return null;
  return {
    description: line.description,
    qty: line.qty,
    unit_price_minor: line.unit_price_minor,
    amount_minor: line.amount_minor,
  };
}

export function parseInvoiceJson(text: string): ExtractedInvoice | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  if (typeof record.vendor_name !== 'string' || typeof record.vendor_id !== 'string') return null;
  if (typeof record.invoice_number !== 'string' || typeof record.invoice_date !== 'string') return null;
  if (typeof record.currency !== 'string' || typeof record.payout_destination !== 'string') return null;
  if (!isMinorUnit(record.total_minor)) return null;
  if (!(record.po_number === null || typeof record.po_number === 'string')) return null;
  if (!Array.isArray(record.line_items) || record.line_items.length === 0) return null;
  const lineItems: LineItem[] = [];
  for (const item of record.line_items) {
    const line = readLine(item);
    if (!line) return null;
    lineItems.push(line);
  }
  const flags = Array.isArray(record.flags) ? record.flags.filter((flag): flag is string => typeof flag === 'string') : [];
  return {
    vendor_name: record.vendor_name,
    vendor_id: record.vendor_id,
    invoice_number: record.invoice_number,
    invoice_date: record.invoice_date,
    po_number: record.po_number,
    currency: record.currency,
    payout_destination: record.payout_destination,
    line_items: lineItems,
    total_minor: record.total_minor,
    flags,
    truncated: record.truncated === true,
  };
}

export type DocumentEnvelopeCheck =
  | { ok: true; kind: 'pdf' | 'polaris_json'; bytes: Uint8Array }
  | { ok: false; code: 'file_too_large' | 'unsupported_media_type' | 'invalid_document' | 'page_limit' };

/** Validates media type, byte size, and PDF header. Page count is resolved separately. */
export function validateDocumentEnvelope(
  mediaType: string,
  bytes: Uint8Array,
  options?: { maxBytes?: number },
): DocumentEnvelopeCheck {
  if (bytes.byteLength === 0) return { ok: false, code: 'invalid_document' };
  const maxBytes = options?.maxBytes ?? MAX_DOCUMENT_BYTES;
  if (bytes.byteLength > maxBytes) return { ok: false, code: 'file_too_large' };
  if (mediaType === 'application/pdf') {
    const header = new TextDecoder('latin1').decode(bytes.subarray(0, 5));
    if (header !== '%PDF-') return { ok: false, code: 'invalid_document' };
    const heuristic = pdfPageCount(bytes);
    if (heuristic > MAX_PDF_PAGES) return { ok: false, code: 'page_limit' };
    return { ok: true, kind: 'pdf', bytes };
  }
  if (mediaType === 'application/vnd.polaris.invoice+json') {
    return { ok: true, kind: 'polaris_json', bytes };
  }
  return { ok: false, code: 'unsupported_media_type' };
}

export type DocumentRead =
  | { ok: true; bytes: Uint8Array; extracted: ExtractedInvoice; canonical: string }
  | { ok: false; code: 'file_too_large' | 'unsupported_media_type' | 'invalid_document' | 'page_limit' | 'unreadable' };

export function readDocument(mediaType: string, bytes: Uint8Array): DocumentRead {
  const envelope = validateDocumentEnvelope(mediaType, bytes);
  if (!envelope.ok) return envelope;
  let jsonText: string | null = null;
  if (envelope.kind === 'pdf') {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const start = text.indexOf(MARK_BEGIN);
    const end = text.indexOf(MARK_END);
    if (start < 0 || end <= start) return { ok: false, code: 'unreadable' };
    jsonText = text.slice(start + MARK_BEGIN.length, end).trim();
  } else {
    jsonText = new TextDecoder('utf-8', { fatal: false }).decode(bytes).trim();
  }
  const extracted = parseInvoiceJson(jsonText);
  if (!extracted) return { ok: false, code: 'unreadable' };
  return { ok: true, bytes, extracted, canonical: jsonText };
}

export function sameInvoice(document: InvoiceBody, claim: InvoiceBody): boolean {
  if (normalizeName(document.vendor_name) !== normalizeName(claim.vendor_name)) return false;
  if (document.vendor_id !== claim.vendor_id) return false;
  if (normalizeInvoiceNumber(document.invoice_number) !== normalizeInvoiceNumber(claim.invoice_number)) return false;
  if (document.invoice_date !== claim.invoice_date) return false;
  if ((document.po_number ?? null) !== (claim.po_number ?? null)) return false;
  if (document.currency.toUpperCase() !== claim.currency.toUpperCase()) return false;
  if (normalizePayout(document.payout_destination) !== normalizePayout(claim.payout_destination)) return false;
  if (document.total_minor !== claim.total_minor) return false;
  if (document.line_items.length !== claim.line_items.length) return false;
  return document.line_items.every((line, index) => {
    const other = claim.line_items[index];
    return (
      line.description === other.description &&
      line.qty === other.qty &&
      line.unit_price_minor === other.unit_price_minor &&
      line.amount_minor === other.amount_minor
    );
  });
}
