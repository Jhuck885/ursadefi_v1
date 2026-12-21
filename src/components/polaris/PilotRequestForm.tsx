'use client';

import { useState } from 'react';
import { writeLeadCaptureStatus } from '@/lib/polaris/lead-capture';
import {
  MONTHLY_VOLUMES,
  PILOT_FIELDS,
  validatePilotRequest,
  type MonthlyVolume,
  type PilotField,
  type PilotFieldErrors,
} from '@/lib/polaris/pilot-request';

const SUCCESS = "Pilot request logged — we'll follow up directly.";

function fieldId(field: PilotField): string {
  switch (field) {
    case 'work_email':
      return 'pilot-email';
    case 'company':
      return 'pilot-company';
    case 'monthly_invoice_volume':
      return 'pilot-volume';
    case 'notes':
      return 'pilot-notes';
    default: {
      const neverField: never = field;
      return neverField;
    }
  }
}

type Status = 'idle' | 'sending' | 'success' | 'error';

export default function PilotRequestForm() {
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [volume, setVolume] = useState<MonthlyVolume | ''>('');
  const [notes, setNotes] = useState('');
  const [website, setWebsite] = useState('');
  const [errors, setErrors] = useState<PilotFieldErrors>({});
  const [banner, setBanner] = useState('');
  const [requestId, setRequestId] = useState('');
  const [status, setStatus] = useState<Status>('idle');

  function payload(nextWebsite = website) {
    return {
      work_email: email,
      company,
      monthly_invoice_volume: volume,
      notes,
      website: nextWebsite,
    };
  }

  function blur(field: PilotField) {
    const checked = validatePilotRequest({ ...payload(''), [field]: fieldValue(field) });
    setErrors((current) => {
      const next = { ...current };
      if (checked.kind === 'invalid' && checked.fields[field]) next[field] = checked.fields[field];
      else delete next[field];
      return next;
    });
  }

  function fieldValue(field: PilotField): string {
    switch (field) {
      case 'work_email':
        return email;
      case 'company':
        return company;
      case 'monthly_invoice_volume':
        return volume;
      case 'notes':
        return notes;
      default: {
        const neverField: never = field;
        return neverField;
      }
    }
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'sending') return;
    const checked = validatePilotRequest(payload(''));
    if (checked.kind === 'invalid') {
      setErrors(checked.fields);
      setBanner(checked.error);
      setStatus('error');
      const first = PILOT_FIELDS.find((field) => checked.fields[field]);
      if (first) document.getElementById(fieldId(first))?.focus();
      return;
    }
    setErrors({});
    setBanner('');
    setStatus('sending');
    try {
      const response = await fetch('/api/v1/polaris/pilot-requests', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload()),
      });
      let body: { ok?: boolean; requestId?: string; error?: string; fields?: PilotFieldErrors } = {};
      try {
        body = (await response.json()) as typeof body;
      } catch {
        body = {};
      }
      if (response.status === 422) {
        setErrors(body.fields ?? {});
        setBanner(body.error || 'Check the highlighted fields.');
        setStatus('error');
        return;
      }
      if (!response.ok || !body.ok || !body.requestId) {
        setBanner(body.error || 'The pilot request could not be sent.');
        setStatus('error');
        return;
      }
      setRequestId(body.requestId);
      writeLeadCaptureStatus('dismissed');
      setStatus('success');
    } catch {
      setBanner("Couldn't send the pilot request. Try again.");
      setStatus('error');
    }
  }

  if (status === 'success') {
    return (
      <div className="po-form-ok" role="status">
        <p className="po-action-line">{SUCCESS}</p>
        <p className="po-meta po-mono">Request {requestId}</p>
      </div>
    );
  }

  return (
    <form className="po-form" onSubmit={(event) => void onSubmit(event)} noValidate aria-busy={status === 'sending'}>
      {status === 'error' && banner ? (
        <p className="po-form-banner" role="alert">
          {banner}
        </p>
      ) : null}
      <div className="po-form-row">
        <div className="po-field">
          <label htmlFor="pilot-company">Company</label>
          <input
            id="pilot-company"
            name="company"
            type="text"
            autoComplete="organization"
            required
            maxLength={160}
            value={company}
            aria-invalid={errors.company ? true : undefined}
            aria-describedby={errors.company ? 'pilot-company-error' : undefined}
            onBlur={() => blur('company')}
            onChange={(event) => setCompany(event.target.value)}
          />
          {errors.company ? (
            <p id="pilot-company-error" className="po-field-error">
              {errors.company}
            </p>
          ) : null}
        </div>
        <div className="po-field">
          <label htmlFor="pilot-email">Work email</label>
          <input
            id="pilot-email"
            name="work_email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            spellCheck={false}
            value={email}
            aria-invalid={errors.work_email ? true : undefined}
            aria-describedby={errors.work_email ? 'pilot-email-error' : undefined}
            onBlur={() => blur('work_email')}
            onChange={(event) => setEmail(event.target.value)}
          />
          {errors.work_email ? (
            <p id="pilot-email-error" className="po-field-error">
              {errors.work_email}
            </p>
          ) : null}
        </div>
      </div>
      <div className="po-field">
        <label htmlFor="pilot-volume">Monthly invoice volume</label>
        <select
          id="pilot-volume"
          name="monthly_invoice_volume"
          required
          value={volume}
          aria-invalid={errors.monthly_invoice_volume ? true : undefined}
          aria-describedby={errors.monthly_invoice_volume ? 'pilot-volume-error' : undefined}
          onBlur={() => blur('monthly_invoice_volume')}
          onChange={(event) => setVolume(event.target.value as MonthlyVolume | '')}
        >
          <option value="">Select a range</option>
          {MONTHLY_VOLUMES.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        {errors.monthly_invoice_volume ? (
          <p id="pilot-volume-error" className="po-field-error">
            {errors.monthly_invoice_volume}
          </p>
        ) : null}
      </div>
      <div className="po-field">
        <label htmlFor="pilot-notes">Notes</label>
        <textarea
          id="pilot-notes"
          name="notes"
          maxLength={1000}
          value={notes}
          aria-invalid={errors.notes ? true : undefined}
          aria-describedby={errors.notes ? 'pilot-notes-hint pilot-notes-error' : 'pilot-notes-hint'}
          onBlur={() => blur('notes')}
          onChange={(event) => setNotes(event.target.value)}
        />
        <p id="pilot-notes-hint" className="po-help">
          Optional. Payment rail or agent stack.
        </p>
        {errors.notes ? (
          <p id="pilot-notes-error" className="po-field-error">
            {errors.notes}
          </p>
        ) : null}
      </div>
      <div className="po-hp" aria-hidden="true">
        <label htmlFor="pilot-website">Website</label>
        <input
          id="pilot-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
        />
      </div>
      <button type="submit" className="po-verify po-pilot-submit" disabled={status === 'sending'}>
        {status === 'sending' ? 'Sending…' : 'Submit request'}
      </button>
    </form>
  );
}
