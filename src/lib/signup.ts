/**
 * Sign-up form (pure, browser + server). One validator for blur checks in the browser and the
 * server route, so the messages match. Fields map 1:1 onto the profiles row used by /profile.
 */

/** Currencies the app really bills in. One entry = shown fixed (disabled select). */
export const INVOICE_CURRENCIES = ['USD'] as const;
export type InvoiceCurrency = (typeof INVOICE_CURRENCIES)[number];

export interface SignupInput {
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  cityStateZip: string;
  country: string;
  logoDataUrl: string;
}

export type SignupField = keyof SignupInput;
export type SignupErrors = Partial<Record<SignupField, string>>;

/** Order on the page; the first invalid one gets focus. */
export const SIGNUP_FIELDS: readonly SignupField[] = [
  'companyName', 'contactName', 'email', 'phone', 'address', 'cityStateZip', 'country', 'logoDataUrl',
];

export const EMPTY_SIGNUP: SignupInput = {
  companyName: '', contactName: '', email: '', phone: '', address: '', cityStateZip: '', country: '', logoDataUrl: '',
};

export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export const LOGO_MAX_BYTES = 300 * 1024;
export const LOGO_ERROR = 'Logo must be PNG, JPG, WebP or GIF, 300 KB or smaller.';

const MAX_LEN = 200;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[+()\-.\s\d]{7,25}$/;
const LOGO_RE = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/;

const MESSAGES: Record<Exclude<SignupField, 'logoDataUrl'>, string> = {
  companyName: 'Enter a business name.',
  contactName: 'Enter a contact name.',
  email: 'Enter a valid email, like billing@yourcompany.com.',
  phone: 'Enter a valid phone number, or leave it blank.',
  address: 'Enter a street address.',
  cityStateZip: 'Enter a city, state and ZIP.',
  country: 'Enter a country.',
};

function logoBytes(b64: string): number {
  return Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
}

/** One field's error, or undefined. */
export function validateSignupField(field: SignupField, raw: unknown): string | undefined {
  const v = typeof raw === 'string' ? raw.trim() : '';
  switch (field) {
    case 'phone':
      return v === '' || PHONE_RE.test(v) ? undefined : MESSAGES.phone;
    case 'email':
      return v.length <= MAX_LEN && EMAIL_RE.test(v) ? undefined : MESSAGES.email;
    case 'logoDataUrl': {
      if (v === '') return undefined;
      const m = LOGO_RE.exec(v);
      return m && logoBytes(m[2]) <= LOGO_MAX_BYTES ? undefined : LOGO_ERROR;
    }
    default:
      return v !== '' && v.length <= MAX_LEN ? undefined : MESSAGES[field];
  }
}

/** Validate an untrusted body. Returns trimmed values or per-field errors. */
export function validateSignup(body: unknown):
  | { ok: true; value: SignupInput }
  | { ok: false; errors: SignupErrors } {
  const src = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const value = { ...EMPTY_SIGNUP };
  const errors: SignupErrors = {};
  for (const f of SIGNUP_FIELDS) {
    const raw = src[f];
    value[f] = typeof raw === 'string' ? raw.trim() : '';
    const err = validateSignupField(f, raw);
    if (err) errors[f] = err;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

/** profiles columns for a validated sign-up (same columns /profile writes, plus contact_name). */
export function signupToProfileRow(v: SignupInput) {
  return {
    company_name: v.companyName,
    contact_name: v.contactName,
    email: v.email,
    phone: v.phone || null,
    address: v.address,
    city_state_zip: v.cityStateZip,
    country: v.country,
    logo_data_url: v.logoDataUrl || null,
  };
}

/** A profile row counts as an account once it has a business name or username (as /profile does). */
export function hasAccount(row: { company_name?: string | null; username?: string | null } | null | undefined): boolean {
  return !!(row && ((row.company_name ?? '').trim() || (row.username ?? '').trim()));
}

/** Device draft of step 1, so a failed or cancelled Xaman step loses nothing. Cleared on success. */
export const SIGNUP_DRAFT_KEY = 'ursa_signup_draft';
/** One-time dashboard banner after sign-up. */
export const FIRST_RUN_KEY = 'ursa_first_run';
