'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, Building2, Loader2 } from 'lucide-react';
import { useWallet } from '@/context/WalletContext';
import XRPLConnect, { type XamanFailure } from '@/components/XRPLConnect';
import { api } from '@/lib/data-client';
import { profileKey } from '@/lib/profile-save';
import {
  EMPTY_SIGNUP, FIRST_RUN_KEY, INVOICE_CURRENCIES, LOGO_ERROR, LOGO_MAX_BYTES, LOGO_TYPES, SIGNUP_DRAFT_KEY,
  SIGNUP_FIELDS, hasAccount, validateSignup, validateSignupField,
  type SignupErrors, type SignupField, type SignupInput,
} from '@/lib/signup';

type Banner =
  | { kind: 'xaman'; reason: XamanFailure }
  | { kind: 'has_account' }
  | { kind: 'save_failed' }
  | { kind: 'check_failed' };

const XAMAN_COPY: Record<XamanFailure, string> = {
  rejected: 'Sign-in was cancelled in Xaman. Your details are saved. Try again.',
  expired: 'The Xaman request expired. Your details are saved. Try again.',
  failed: "We couldn't start Xaman sign-in. Your details are saved. Try again.",
};

const INPUT =
  'w-full h-11 bg-[var(--bg-primary)] border rounded-[6px] px-4 text-sm focus:outline-none focus:border-[var(--brand-primary)] ';

function readDraft(): SignupInput {
  try {
    const raw = localStorage.getItem(SIGNUP_DRAFT_KEY);
    const v = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== 'object') return EMPTY_SIGNUP;
    const out = { ...EMPTY_SIGNUP };
    for (const f of SIGNUP_FIELDS) if (typeof v[f] === 'string') out[f] = v[f];
    return out;
  } catch {
    return EMPTY_SIGNUP;
  }
}

async function postSignup(body: Record<string, unknown>) {
  try {
    const res = await fetch('/api/signup', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({}));
    return { status: res.status, ok: res.ok, code: j?.code as string | undefined, fields: j?.fields as SignupErrors | undefined, data: j?.data };
  } catch {
    return { status: 0, ok: false, code: undefined, fields: undefined, data: undefined };
  }
}

export default function SignupClient() {
  const router = useRouter();
  const { wallet, isReady } = useWallet();
  const [step, setStep] = useState<1 | 2>(1);
  const [values, setValues] = useState<SignupInput>(EMPTY_SIGNUP);
  const [errors, setErrors] = useState<SignupErrors>({});
  const [banner, setBanner] = useState<Banner | null>(null);
  const [checking, setChecking] = useState(false);
  const [creating, setCreating] = useState(false);
  const [justSigned, setJustSigned] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const refs = useRef<Partial<Record<SignupField, HTMLElement | null>>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // A wallet that was signed in before this page opened (e.g. sent here from /login).
  const [preSigned, setPreSigned] = useState(false);

  useEffect(() => {
    setValues(readDraft());
    setDraftLoaded(true);
  }, []);

  // Keep step 1 on this device, so a failed or cancelled Xaman step loses nothing.
  useEffect(() => {
    if (!draftLoaded) return;
    try {
      localStorage.setItem(SIGNUP_DRAFT_KEY, JSON.stringify(values));
    } catch {
      /* storage full or blocked: the form still works */
    }
  }, [values, draftLoaded]);

  // Already signed in: say so, and never offer to overwrite an existing account.
  useEffect(() => {
    if (!isReady || !wallet?.address || justSigned) return;
    setPreSigned(true);
    let cancelled = false;
    api.getProfile().then((r) => {
      if (!cancelled && !r.error && hasAccount(r.data)) setBanner({ kind: 'has_account' });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, wallet?.address]);

  const setField = (f: SignupField, v: string) => {
    setValues((prev) => ({ ...prev, [f]: v }));
    if (errors[f]) setErrors((prev) => ({ ...prev, [f]: validateSignupField(f, v) }));
  };
  const blur = (f: SignupField) => setErrors((prev) => ({ ...prev, [f]: validateSignupField(f, values[f]) }));

  const focusFirst = (errs: SignupErrors) => {
    const first = SIGNUP_FIELDS.find((f) => errs[f]);
    if (first) (first === 'logoDataUrl' ? fileRef.current : refs.current[first])?.focus();
  };

  const goStep = (s: 1 | 2) => {
    setStep(s);
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  const onContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    const local = validateSignup(values);
    if (!local.ok) {
      setErrors(local.errors);
      focusFirst(local.errors);
      return;
    }
    setErrors({});
    setChecking(true);
    const r = await postSignup({ ...values, validateOnly: true });
    setChecking(false);
    if (r.status === 422 && r.fields) {
      setErrors(r.fields);
      focusFirst(r.fields);
      return;
    }
    if (!r.ok) {
      setBanner({ kind: 'check_failed' });
      return;
    }
    if (banner?.kind !== 'has_account') setBanner(null);
    goStep(2);
  };

  const onLogo = (file: File | undefined) => {
    if (!file) return;
    if (!(LOGO_TYPES as readonly string[]).includes(file.type) || file.size > LOGO_MAX_BYTES) {
      setErrors((prev) => ({ ...prev, logoDataUrl: LOGO_ERROR }));
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      setErrors((prev) => ({ ...prev, logoDataUrl: undefined }));
      setValues((prev) => ({ ...prev, logoDataUrl: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  };

  const create = useCallback(async () => {
    if (!wallet?.address) return;
    setCreating(true);
    setBanner(null);
    const r = await postSignup({ ...values });
    setCreating(false);
    if (r.ok) {
      try {
        // Device copy in the /profile shape, so the banner and PDF show it right away.
        localStorage.setItem(profileKey(wallet.address), JSON.stringify({
          username: '', companyName: values.companyName, contactName: values.contactName, website: '',
          phone: values.phone, email: values.email, address: values.address, cityStateZip: values.cityStateZip,
          country: values.country, ein: '', tagline: '', logoDataUrl: values.logoDataUrl,
        }));
        localStorage.removeItem(SIGNUP_DRAFT_KEY);
        sessionStorage.setItem(FIRST_RUN_KEY, '1');
        window.dispatchEvent(new Event('company-profile-updated'));
      } catch {
        /* storage blocked: the account is saved on the server */
      }
      router.replace('/dashboard');
      return;
    }
    if (r.status === 409 && r.code === 'has_account') setBanner({ kind: 'has_account' });
    else if (r.status === 422 && r.fields) {
      setErrors(r.fields);
      goStep(1);
      requestAnimationFrame(() => focusFirst(r.fields!));
    } else setBanner({ kind: 'save_failed' });
  }, [wallet?.address, values, router]);

  // Fresh Xaman sign-in on step 2: save the account straight away.
  useEffect(() => {
    if (justSigned && wallet?.address && step === 2) {
      setJustSigned(false);
      create();
    }
  }, [justSigned, wallet?.address, step, create]);

  const fieldErrorId = (f: SignupField) => `${f}-error`;
  const describedBy = (f: SignupField, helper?: string) =>
    [helper, errors[f] ? fieldErrorId(f) : null].filter(Boolean).join(' ') || undefined;

  const FieldError = ({ f }: { f: SignupField }) =>
    errors[f] ? (
      <p id={fieldErrorId(f)} className="mt-1.5 flex items-start gap-1.5 text-xs text-[var(--danger)]">
        <AlertCircle className="w-3.5 h-3.5 mt-px flex-shrink-0" aria-hidden />
        <span>{errors[f]}</span>
      </p>
    ) : null;

  const Label = ({ f, text, required }: { f: string; text: string; required?: boolean }) => (
    <label htmlFor={f} className="block text-xs text-[var(--text-secondary)] mb-1.5">
      {text}
      {required && (
        <>
          <span aria-hidden> *</span>
          <span className="sr-only"> (Required)</span>
        </>
      )}
    </label>
  );

  const textField = (
    f: Exclude<SignupField, 'logoDataUrl'>,
    label: string,
    opts: { required?: boolean; type?: string; autoComplete?: string; helper?: string; inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'] } = {},
  ) => {
    const helperId = opts.helper ? `${f}-help` : undefined;
    return (
      <div>
        <Label f={f} text={label} required={opts.required} />
        <input
          id={f}
          name={f}
          ref={(el) => {
            refs.current[f] = el;
          }}
          type={opts.type || 'text'}
          autoComplete={opts.autoComplete}
          inputMode={opts.inputMode}
          value={values[f]}
          onChange={(e) => setField(f, e.target.value)}
          onBlur={() => blur(f)}
          aria-invalid={errors[f] ? true : undefined}
          aria-describedby={describedBy(f, helperId)}
          aria-required={opts.required || undefined}
          className={INPUT + (errors[f] ? 'border-[var(--danger)]' : 'border-[var(--border-input)]')}
        />
        {opts.helper && (
          <p id={helperId} className="mt-1.5 text-xs text-[var(--text-muted)]">
            {opts.helper}
          </p>
        )}
        <FieldError f={f} />
      </div>
    );
  };

  const shortWallet = wallet?.address ? `${wallet.address.slice(0, 8)}…${wallet.address.slice(-6)}` : '';
  const currencyFixed = INVOICE_CURRENCIES.length === 1;

  return (
    <div className="relative px-4 py-10 text-[var(--text-primary)]">
      <div className="relative z-10 mx-auto w-full max-w-[560px]">
        {banner && (
          <div
            role="alert"
            className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border px-4 py-3 text-sm ${
              banner.kind === 'has_account'
                ? 'border-[var(--border-color)] bg-[var(--bg-secondary)]'
                : 'border-[var(--danger-border)] bg-[var(--danger-bg)]'
            }`}
          >
            <span className="flex items-start gap-2">
              {banner.kind !== 'has_account' && <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-[var(--danger)]" aria-hidden />}
              <span>
                {banner.kind === 'xaman' && XAMAN_COPY[banner.reason]}
                {banner.kind === 'has_account' && 'This wallet already has an Ursa account.'}
                {banner.kind === 'save_failed' && "We couldn't save your account. Check your connection and try again."}
                {banner.kind === 'check_failed' && "We couldn't check your details. Check your connection and try again."}
              </span>
            </span>
            {banner.kind === 'has_account' && (
              <Link href="/dashboard" className="btn-primary px-4 py-2 text-sm inline-flex items-center">
                Go to dashboard
              </Link>
            )}
            {banner.kind === 'save_failed' && wallet?.address && (
              <button type="button" onClick={create} disabled={creating} className="btn-outline px-4 py-2 text-sm">
                Try again
              </button>
            )}
          </div>
        )}

        {banner?.kind !== 'has_account' && (
        <div className="rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4 sm:p-6">
          <p className="text-xs font-medium text-[var(--brand-ink)]">
            {step === 1 ? 'Step 1 of 2 · Business details' : 'Step 2 of 2 · Connect Xaman for payouts'}
          </p>
          <h1 ref={headingRef} tabIndex={-1} className="mt-1 text-2xl font-semibold tracking-tight focus:outline-none">
            Create your Ursa account
          </h1>

          {step === 1 ? (
            <form noValidate onSubmit={onContinue} className="mt-6 space-y-5">
              {textField('companyName', 'Business name', { required: true, autoComplete: 'organization' })}
              {textField('contactName', 'Contact name', { required: true, autoComplete: 'name' })}
              {textField('email', 'Email', {
                required: true, type: 'email', autoComplete: 'email', helper: 'Shown on your invoices for client replies.',
              })}
              {textField('phone', 'Phone (optional)', { type: 'tel', autoComplete: 'tel', inputMode: 'tel' })}
              {textField('address', 'Street', { required: true, autoComplete: 'street-address' })}
              <div className="grid gap-5 md:grid-cols-2">
                {textField('cityStateZip', 'City, State ZIP', { required: true, autoComplete: 'address-level2' })}
                {textField('country', 'Country', { required: true, autoComplete: 'country-name' })}
              </div>

              <div>
                <label htmlFor="currency" className="block text-xs text-[var(--text-secondary)] mb-1.5">
                  Invoice currency
                </label>
                {currencyFixed ? (
                  // One billing currency: a read-only field, so it never reads as a choice.
                  <input
                    id="currency"
                    type="text"
                    readOnly
                    value="USD · US dollar"
                    aria-describedby="currency-help"
                    className={INPUT + 'border-[var(--border-input)] text-[var(--text-secondary)] cursor-default'}
                  />
                ) : (
                  <select id="currency" defaultValue="USD" aria-describedby="currency-help" className={INPUT + 'border-[var(--border-input)]'}>
                    {INVOICE_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
                <p id="currency-help" className="mt-1.5 text-xs text-[var(--text-muted)]">
                  Invoices are billed in USD. Clients settle in RLUSD or XRP.
                </p>
              </div>

              <div>
                <span id="logo-label" className="block text-xs text-[var(--text-secondary)] mb-1.5">
                  Logo (optional)
                </span>
                <div className="flex items-center gap-4">
                  <div
                    className="w-24 h-24 rounded-[10px] border border-dashed border-[var(--border-input)] bg-[var(--bg-primary)] flex items-center justify-center overflow-hidden flex-shrink-0"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      onLogo(e.dataTransfer.files?.[0]);
                    }}
                  >
                    {values.logoDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={values.logoDataUrl} alt="Your logo" className="w-full h-full object-contain" />
                    ) : (
                      <Building2 className="w-8 h-8 text-[var(--text-muted)]" aria-hidden />
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      ref={(el) => {
                        refs.current.logoDataUrl = el;
                      }}
                      onClick={() => fileRef.current?.click()}
                      aria-describedby={describedBy('logoDataUrl', 'logo-help')}
                      className="btn-outline h-11 px-4 text-sm"
                    >
                      {values.logoDataUrl ? 'Replace logo' : 'Upload logo'}
                    </button>
                    {values.logoDataUrl && (
                      <button type="button" onClick={() => setField('logoDataUrl', '')} className="h-11 px-3 text-sm text-[var(--text-secondary)] underline underline-offset-2">
                        Remove
                      </button>
                    )}
                  </div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept={LOGO_TYPES.join(',')}
                    aria-labelledby="logo-label"
                    tabIndex={-1}
                    className="sr-only"
                    onChange={(e) => {
                      onLogo(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </div>
                <p id="logo-help" className="mt-1.5 text-xs text-[var(--text-muted)]">
                  Your logo is the main branding on your invoices. PNG, JPG, WebP or GIF, up to 300 KB.
                </p>
                <FieldError f="logoDataUrl" />
              </div>

              <div className="flex sm:justify-end pt-1">
                <button
                  type="submit"
                  disabled={checking}
                  className="btn-primary h-11 w-full sm:w-auto px-8 text-sm inline-flex items-center justify-center gap-2"
                >
                  {checking && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
                  Continue
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-6 space-y-5">
              <div className="flex items-center justify-between gap-3 rounded-[6px] border border-[var(--border-color)] bg-[var(--bg-primary)] px-4 py-3 text-sm">
                <span className="min-w-0 truncate">
                  <strong>{values.companyName}</strong>
                  <span className="text-[var(--text-secondary)]"> · {values.email}</span>
                </span>
                <button type="button" onClick={() => goStep(1)} className="text-[var(--brand-ink)] font-medium underline underline-offset-2 flex-shrink-0">
                  Edit
                </button>
              </div>
              <p className="text-sm text-[var(--text-secondary)]">Clients pay this wallet. You sign in Xaman.</p>

              {creating ? (
                <div role="status" className="h-[52px] w-full rounded-full btn-primary inline-flex items-center justify-center gap-2 text-sm" aria-disabled="true">
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                  Creating account…
                </div>
              ) : preSigned && wallet?.address ? (
                <div className="space-y-3">
                  <p className="text-sm">
                    Wallet connected: <span className="font-mono">{shortWallet}</span>
                  </p>
                  <button
                    type="button"
                    onClick={create}
                    className="w-full h-[52px] rounded-full btn-primary text-sm font-semibold"
                  >
                    Create account
                  </button>
                </div>
              ) : (
                <XRPLConnect
                  redirectTo={null}
                  onConnect={() => {
                    setBanner(null);
                    setJustSigned(true);
                  }}
                  onFailed={(reason) => setBanner({ kind: 'xaman', reason })}
                />
              )}

              <p className="text-center text-xs text-[var(--text-secondary)]">Wallet to wallet. Your keys stay in Xaman.</p>
            </div>
          )}
        </div>
        )}

        {banner?.kind !== 'has_account' && (
        <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
          Already have an account?{' '}
          <Link href="/login" className="text-[var(--brand-ink)] font-medium underline underline-offset-2">
            Login
          </Link>
        </p>
        )}
      </div>
    </div>
  );
}
