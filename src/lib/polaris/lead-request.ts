/** Shared work-email capture validation. Safe to import from the browser and the route. */

export const LEAD_SOURCES = ['verdict', 'pdf_limit'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_HONEYPOT_FIELD = 'website';
export const RECEIPT_JTI_RE = /^[A-Za-z0-9._:-]{1,128}$/;

export type LeadInput = {
  work_email: string;
  email_domain: string;
  source: LeadSource;
  receipt_jti: string | null;
};

export type LeadFieldErrors = { work_email?: string };

export type LeadValidation =
  | { kind: 'honeypot' }
  | { kind: 'invalid'; error: string; fields: LeadFieldErrors }
  | { kind: 'valid'; value: LeadInput };

const ALLOWED = new Set(['work_email', 'source', 'receipt_jti', LEAD_HONEYPOT_FIELD]);
const EMAIL_FORBIDDEN = /[\r\n,;<>]/;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isLeadSource(value: string): value is LeadSource {
  return (LEAD_SOURCES as readonly string[]).includes(value);
}

export function emailDomain(workEmail: string): string {
  const at = workEmail.lastIndexOf('@');
  return at >= 0 ? workEmail.slice(at + 1) : '';
}

export function validateWorkEmail(raw: unknown): { ok: true; work_email: string } | { ok: false; error: string } {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return { ok: false, error: 'Enter a work email.' };
  }
  if (EMAIL_FORBIDDEN.test(raw) || raw.length > 254 || /\s/.test(raw.trim())) {
    return { ok: false, error: 'Enter a valid work email.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length > 254 || !EMAIL_RE.test(trimmed)) {
    return { ok: false, error: 'Enter a valid work email.' };
  }
  return { ok: true, work_email: trimmed.toLowerCase() };
}

export function validateLeadRequest(body: unknown): LeadValidation {
  if (!isRecord(body)) {
    return { kind: 'invalid', error: 'The request body must be a JSON object.', fields: {} };
  }

  const honeypot = body[LEAD_HONEYPOT_FIELD];
  if (typeof honeypot === 'string' && honeypot.trim() !== '') {
    return { kind: 'honeypot' };
  }
  if (honeypot !== undefined && honeypot !== null && typeof honeypot !== 'string') {
    return { kind: 'honeypot' };
  }

  for (const key of Object.keys(body)) {
    if (!ALLOWED.has(key)) {
      return { kind: 'invalid', error: 'Unexpected fields in the request.', fields: {} };
    }
  }

  const email = validateWorkEmail(body.work_email);
  if (!email.ok) {
    return { kind: 'invalid', error: email.error, fields: { work_email: email.error } };
  }

  let source: LeadSource = 'verdict';
  if (body.source !== undefined && body.source !== null && body.source !== '') {
    if (typeof body.source !== 'string' || !isLeadSource(body.source)) {
      return { kind: 'invalid', error: 'Unexpected fields in the request.', fields: {} };
    }
    source = body.source;
  }

  let receiptJti: string | null = null;
  if (body.receipt_jti !== undefined && body.receipt_jti !== null && body.receipt_jti !== '') {
    if (typeof body.receipt_jti !== 'string') {
      return { kind: 'invalid', error: 'Unexpected fields in the request.', fields: {} };
    }
    receiptJti = body.receipt_jti;
  }

  return {
    kind: 'valid',
    value: {
      work_email: email.work_email,
      email_domain: emailDomain(email.work_email),
      source,
      receipt_jti: receiptJti,
    },
  };
}

export function isSafeReceiptJti(value: string): boolean {
  return RECEIPT_JTI_RE.test(value);
}
