'use client';

import { useEffect, useId, useRef, useState } from 'react';
import {
  LEAD_CAPTURE_EVENT,
  LEAD_COPY,
  readLeadCaptureStatus,
  writeLeadCaptureStatus,
  type LeadCaptureStatus,
} from '@/lib/polaris/lead-capture';
import { LEAD_HONEYPOT_FIELD, validateWorkEmail, type LeadSource } from '@/lib/polaris/lead-request';

type Variant = 'verdict' | 'pdf_limit';

type Props = {
  variant: Variant;
  receiptJti?: string | null;
  sessionId?: string;
};

export default function WorkEmailCapture({ variant, receiptJti, sessionId }: Props) {
  const headingId = useId();
  const inputId = useId();
  const errorId = useId();
  const savedRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<LeadCaptureStatus | null>(null);
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const justSaved = useRef(false);

  useEffect(() => {
    const sync = () => setStatus(readLeadCaptureStatus());
    sync();
    setHydrated(true);
    window.addEventListener(LEAD_CAPTURE_EVENT, sync);
    return () => window.removeEventListener(LEAD_CAPTURE_EVENT, sync);
  }, []);

  useEffect(() => {
    if (status === 'saved' && justSaved.current) {
      savedRef.current?.focus();
      justSaved.current = false;
    }
  }, [status]);

  if (!hydrated || status === 'dismissed') return null;

  const source: LeadSource = variant === 'pdf_limit' ? 'pdf_limit' : 'verdict';
  const heading = variant === 'pdf_limit' ? LEAD_COPY.limitHeading : LEAD_COPY.verdictHeading;
  const eyebrow = variant === 'pdf_limit' ? LEAD_COPY.limitEyebrow : LEAD_COPY.verdictEyebrow;
  const body = variant === 'pdf_limit' ? LEAD_COPY.limitBody : LEAD_COPY.verdictBody;
  const helper = variant === 'pdf_limit' ? LEAD_COPY.limitHelper : LEAD_COPY.verdictHelper;
  const panelClass = variant === 'pdf_limit' ? 'po-lead po-lead-limit' : 'po-lead';

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const checked = validateWorkEmail(email);
    if (!checked.ok) {
      setError(checked.error);
      inputRef.current?.focus();
      return;
    }
    setError('');
    setSending(true);
    try {
      const response = await fetch('/api/v1/polaris/leads', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(sessionId ? { 'X-Polaris-Demo-Session': sessionId } : {}),
        },
        body: JSON.stringify({
          work_email: email,
          source,
          ...(receiptJti ? { receipt_jti: receiptJti } : {}),
          [LEAD_HONEYPOT_FIELD]: honeypot,
        }),
      });
      if (response.status === 429) {
        setError(LEAD_COPY.rateLimited);
        setSending(false);
        return;
      }
      if (response.status === 422) {
        let fields: { work_email?: string } = {};
        try {
          const payload = (await response.json()) as { fields?: { work_email?: string } };
          fields = payload.fields ?? {};
        } catch {
          fields = {};
        }
        setError(fields.work_email || LEAD_COPY.invalid);
        setSending(false);
        inputRef.current?.focus();
        return;
      }
      let ok = false;
      try {
        const payload = (await response.json()) as { ok?: boolean };
        ok = payload.ok === true;
      } catch {
        ok = false;
      }
      if (!response.ok || !ok) {
        setError(LEAD_COPY.failed);
        setSending(false);
        return;
      }
      justSaved.current = true;
      writeLeadCaptureStatus('saved');
      setStatus('saved');
      setSending(false);
    } catch {
      setError(LEAD_COPY.failed);
      setSending(false);
    }
  }

  function dismiss() {
    writeLeadCaptureStatus('dismissed');
    setStatus('dismissed');
  }

  if (status === 'saved') {
    return (
      <section className={panelClass} aria-labelledby={headingId}>
        <h2 id={headingId} className="po-lead-sr">
          {heading}
        </h2>
        <div className="po-lead-saved" role="status" tabIndex={-1} ref={savedRef}>
          <span className="po-lead-check" aria-hidden="true">
            ✓
          </span>
          <span>{LEAD_COPY.saved}</span>
          <a className="po-link" href="#pilot-request">
            {LEAD_COPY.savedLink}
          </a>
        </div>
      </section>
    );
  }

  return (
    <section className={panelClass} aria-labelledby={headingId}>
      <p className="po-micro">{eyebrow}</p>
      <h2 id={headingId} className="po-lead-heading">
        {heading}
      </h2>
      <p className="po-lead-body">{body}</p>
      <form className="po-lead-form" onSubmit={(event) => void onSubmit(event)} noValidate aria-busy={sending}>
        <div className="po-field po-lead-field">
          <label htmlFor={inputId}>{LEAD_COPY.inputLabel}</label>
          <input
            ref={inputRef}
            id={inputId}
            name="work_email"
            type="email"
            autoComplete="email"
            maxLength={254}
            spellCheck={false}
            placeholder={LEAD_COPY.placeholder}
            value={email}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => setEmail(event.target.value)}
          />
          {error ? (
            <p id={errorId} className="po-field-error">
              {error}
            </p>
          ) : null}
        </div>
        <button type="submit" className="po-secondary po-lead-submit" disabled={sending} aria-busy={sending}>
          {sending ? LEAD_COPY.saving : LEAD_COPY.submit}
        </button>
        <button type="button" className="po-lead-dismiss" onClick={dismiss}>
          {LEAD_COPY.dismiss}
        </button>
        <div className="po-hp" aria-hidden="true">
          <label htmlFor={`${inputId}-hp`}>Website</label>
          <input
            id={`${inputId}-hp`}
            name={LEAD_HONEYPOT_FIELD}
            type="text"
            tabIndex={-1}
            autoComplete="new-password"
            value={honeypot}
            onChange={(event) => setHoneypot(event.target.value)}
          />
        </div>
      </form>
      <p className="po-help po-lead-helper">{helper}</p>
      <a className="po-link po-lead-pilot" href="#pilot-request">
        {LEAD_COPY.pilotLink}
      </a>
    </section>
  );
}
