import { canonicalJson } from './canonical';
import { DEMO_POLICY_ID } from './demo-public';
import { sha256Hex } from './hash';
import type { InvoiceBody, VerifyDocument } from './types';

export type ScenarioId = 'clean' | 'altered' | 'over_cap';

const MARK_BEGIN = 'POLARIS-INVOICE-BEGIN';
const MARK_END = 'POLARIS-INVOICE-END';

const CLEAN_LINES: InvoiceBody['line_items'] = [
  { description: 'Industrial filters', qty: 2, unit_price_minor: 84000, amount_minor: 168000 },
  { description: 'Seal kits', qty: 4, unit_price_minor: 40000, amount_minor: 160000 },
  { description: 'Freight', qty: 1, unit_price_minor: 100000, amount_minor: 100000 },
];

const OVER_CAP_LINES: InvoiceBody['line_items'] = [
  { description: 'Compressor assembly', qty: 1, unit_price_minor: 800000, amount_minor: 800000 },
  { description: 'Installation', qty: 1, unit_price_minor: 300000, amount_minor: 300000 },
  { description: 'Site freight', qty: 1, unit_price_minor: 140000, amount_minor: 140000 },
];

export const SCENARIOS: readonly {
  id: ScenarioId;
  title: string;
  subtitle: string;
  fixtureId: string;
  claim: InvoiceBody;
}[] = [
  {
    id: 'clean',
    title: 'Clean invoice',
    subtitle: 'Approved vendor, matching\u00A0PO',
    fixtureId: 'fixture-01',
    claim: {
      vendor_name: 'Helios Components',
      vendor_id: 'ven_helios',
      invoice_number: 'INV-10482',
      invoice_date: '2026-12-01',
      po_number: 'PO-10482',
      currency: 'USD',
      payout_destination: 'ACH ****4821',
      line_items: CLEAN_LINES,
      total_minor: 428000,
    },
  },
  {
    id: 'altered',
    title: 'Altered payout',
    subtitle: 'Payout details changed on the draft',
    fixtureId: 'fixture-02',
    claim: {
      vendor_name: 'Helios Components',
      vendor_id: 'ven_helios',
      invoice_number: 'INV-10499',
      invoice_date: '2026-12-04',
      po_number: 'PO-10482',
      currency: 'USD',
      payout_destination: 'ACH ****7730',
      line_items: CLEAN_LINES,
      total_minor: 428000,
    },
  },
  {
    id: 'over_cap',
    title: 'Over cap / no PO',
    subtitle: 'Above the auto-pay limit',
    fixtureId: 'fixture-03',
    claim: {
      vendor_name: 'Helios Components',
      vendor_id: 'ven_helios',
      invoice_number: 'INV-10510',
      invoice_date: '2026-12-11',
      po_number: null,
      currency: 'USD',
      payout_destination: 'ACH ****4821',
      line_items: OVER_CAP_LINES,
      total_minor: 1240000,
    },
  },
];

export function scenarioById(id: ScenarioId) {
  const found = SCENARIOS.find((scenario) => scenario.id === id);
  if (!found) throw new Error(`unknown scenario ${id}`);
  return found;
}

/** One-page PDF whose raw bytes are the document the API hashes. */
export function invoicePdfBytes(claim: InvoiceBody): Uint8Array {
  const payload = `${MARK_BEGIN}\n${canonicalJson(claim)}\n${MARK_END}\n`;
  const stream = `BT /F1 11 Tf 72 720 Td (Invoice fixture) Tj ET\n${payload}`;
  const streamBytes = new TextEncoder().encode(stream);
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Count 1 /Kids [3 0 R] >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Courier >> >> >> >> endobj\n',
    `4 0 obj << /Length ${streamBytes.length} >> stream\n`,
  ];
  const chunks: Uint8Array[] = [new TextEncoder().encode('%PDF-1.4\n')];
  const offsets: number[] = [0];
  let cursor = chunks[0].length;
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(cursor);
    const part = new TextEncoder().encode(objects[i]);
    chunks.push(part);
    cursor += part.length;
    if (i === objects.length - 1) {
      chunks.push(streamBytes);
      cursor += streamBytes.length;
      const end = new TextEncoder().encode('endstream\nendobj\n');
      chunks.push(end);
      cursor += end.length;
    }
  }
  const xrefStart = cursor;
  let xref = `xref\n0 ${objects.length + 1}\n`;
  xref += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    xref += `${offsets[i].toString().padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  chunks.push(new TextEncoder().encode(xref));
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

const pdfCache = new Map<ScenarioId, Uint8Array>();

export function scenarioPdf(id: ScenarioId): Uint8Array {
  const cached = pdfCache.get(id);
  if (cached) return cached;
  const bytes = invoicePdfBytes(scenarioById(id).claim);
  pdfCache.set(id, bytes);
  return bytes;
}

export function scenarioDocument(id: ScenarioId): VerifyDocument {
  const scenario = scenarioById(id);
  return {
    filename: `${scenario.fixtureId}.pdf`,
    media_type: 'application/pdf',
    content_base64: bytesToBase64(scenarioPdf(id)),
  };
}

export function scenarioRequest(id: ScenarioId) {
  const scenario = scenarioById(id);
  return {
    policy_id: DEMO_POLICY_ID,
    claim: {
      ...scenario.claim,
      line_items: scenario.claim.line_items.map((line) => ({ ...line })),
    },
    document: scenarioDocument(id),
  };
}

let fixtureHashes: Map<string, ScenarioId> | null = null;

/** Matches raw SHA-256 hashes of the three built-in sample PDFs (used for zero-cost demo fast-path). */
export function matchDemoFixtureHash(invoiceHash: string): ScenarioId | null {
  if (!fixtureHashes) {
    fixtureHashes = new Map(
      SCENARIOS.map((scenario) => [`sha256:${sha256Hex(scenarioPdf(scenario.id))}`, scenario.id]),
    );
  }
  return fixtureHashes.get(invoiceHash) ?? null;
}
