/** Shared pilot-request validation. Safe to import from the browser and the route. */

export const MONTHLY_VOLUMES = ['<500', '500-5,000', '5,000+'] as const;
export type MonthlyVolume = (typeof MONTHLY_VOLUMES)[number];

export const PILOT_FIELDS = ['work_email', 'company', 'monthly_invoice_volume', 'notes'] as const;
export type PilotField = (typeof PILOT_FIELDS)[number];
export type PilotFieldErrors = Partial<Record<PilotField, string>>;

export type PilotInput = {
  work_email: string;
  company: string;
  monthly_invoice_volume: MonthlyVolume;
  notes: string | null;
};

export type PilotValidation =
  | { kind: 'honeypot' }
  | { kind: 'invalid'; error: string; fields: PilotFieldErrors }
  | { kind: 'valid'; value: PilotInput };

const ALLOWED = new Set(['work_email', 'company', 'monthly_invoice_volume', 'notes', 'website']);
const EMAIL_FORBIDDEN = /[\r\n,;<>]/;
const LINE_BREAK = /[\r\n]/;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isMonthlyVolume(value: string): value is MonthlyVolume {
  return (MONTHLY_VOLUMES as readonly string[]).includes(value);
}

export function validatePilotRequest(body: unknown): PilotValidation {
  if (!isRecord(body)) {
    return { kind: 'invalid', error: 'The request body must be a JSON object.', fields: {} };
  }
  const website = body.website;
  const honeypotFilled = !(website === undefined || website === null || (typeof website === 'string' && website.trim() === ''));
  if (honeypotFilled) return { kind: 'honeypot' };

  for (const key of Object.keys(body)) {
    if (!ALLOWED.has(key)) {
      return { kind: 'invalid', error: 'Unexpected fields in the request.', fields: {} };
    }
  }

  const fields: PilotFieldErrors = {};
  let workEmail = '';
  let company = '';
  let volume: MonthlyVolume | null = null;
  let notes: string | null = null;

  const emailRaw = body.work_email;
  if (typeof emailRaw !== 'string' || emailRaw.trim() === '') {
    fields.work_email = 'Enter a work email.';
  } else if (EMAIL_FORBIDDEN.test(emailRaw) || emailRaw.length > 254) {
    fields.work_email = 'Enter a valid work email without spaces or extra addresses.';
  } else {
    const trimmed = emailRaw.trim();
    if (trimmed.length > 254 || !EMAIL_RE.test(trimmed)) {
      fields.work_email = 'Enter a valid work email.';
    } else {
      workEmail = trimmed;
    }
  }

  const companyRaw = body.company;
  if (typeof companyRaw !== 'string') {
    fields.company = 'Enter a company name.';
  } else if (LINE_BREAK.test(companyRaw)) {
    fields.company = 'Company cannot include line breaks.';
  } else {
    const trimmed = companyRaw.trim();
    if (trimmed.length < 1) fields.company = 'Enter a company name.';
    else if (trimmed.length > 160) fields.company = 'Company must be 160 characters or fewer.';
    else company = trimmed;
  }

  const volumeRaw = body.monthly_invoice_volume;
  if (typeof volumeRaw !== 'string' || !isMonthlyVolume(volumeRaw)) {
    fields.monthly_invoice_volume = 'Select a monthly invoice volume.';
  } else {
    volume = volumeRaw;
  }

  const notesRaw = body.notes;
  if (notesRaw === undefined || notesRaw === null || notesRaw === '') {
    notes = null;
  } else if (typeof notesRaw !== 'string') {
    fields.notes = 'Notes must be text.';
  } else if (notesRaw.trim().length > 1000) {
    fields.notes = 'Notes must be 1000 characters or fewer.';
  } else {
    const trimmed = notesRaw.trim();
    notes = trimmed === '' ? null : trimmed;
  }

  if (Object.keys(fields).length > 0 || !volume) {
    return { kind: 'invalid', error: 'Check the highlighted fields.', fields };
  }

  return {
    kind: 'valid',
    value: {
      work_email: workEmail,
      company,
      monthly_invoice_volume: volume,
      notes,
    },
  };
}
