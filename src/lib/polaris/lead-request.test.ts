import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { LEAD_COPY, leadCaptureHidesForm, readLeadCaptureStatus, writeLeadCaptureStatus } from './lead-capture';
import { isSafeReceiptJti, validateLeadRequest, validateWorkEmail } from './lead-request';

describe('validateLeadRequest', () => {
  it('accepts a trimmed work email and optional source and receipt_jti', () => {
    const checked = validateLeadRequest({
      work_email: ' AP@Example.COM ',
      source: 'pdf_limit',
      receipt_jti: 'jti_abc123',
    });
    expect(checked.kind).toBe('valid');
    if (checked.kind !== 'valid') return;
    expect(checked.value).toEqual({
      work_email: 'ap@example.com',
      email_domain: 'example.com',
      source: 'pdf_limit',
      receipt_jti: 'jti_abc123',
    });
  });

  it('defaults source to verdict and accepts free-mail addresses', () => {
    const checked = validateLeadRequest({ work_email: 'pat@gmail.com' });
    expect(checked.kind).toBe('valid');
    if (checked.kind !== 'valid') return;
    expect(checked.value.source).toBe('verdict');
    expect(checked.value.receipt_jti).toBeNull();
  });

  it('treats a filled honeypot as a silent drop before other checks', () => {
    expect(validateLeadRequest({ work_email: 'not-an-email', website: 'https://spam.example' }).kind).toBe('honeypot');
    expect(validateLeadRequest({ website: 'x', source_path: '/evil' }).kind).toBe('honeypot');
  });

  it('rejects unexpected fields including source_path, user_agent, and verdict', () => {
    expect(validateLeadRequest({ work_email: 'ap@example.com', source_path: '/tmp' }).kind).toBe('invalid');
    expect(validateLeadRequest({ work_email: 'ap@example.com', user_agent: 'Bot' }).kind).toBe('invalid');
    expect(validateLeadRequest({ work_email: 'ap@example.com', verdict: 'PASS' }).kind).toBe('invalid');
  });

  it('rejects empty and invalid emails with the capture copy', () => {
    expect(validateWorkEmail('')).toEqual({ ok: false, error: 'Enter a work email.' });
    expect(validateWorkEmail('not-an-email')).toEqual({ ok: false, error: 'Enter a valid work email.' });
    expect(validateWorkEmail('ap@example.com,other@example.com')).toEqual({
      ok: false,
      error: 'Enter a valid work email.',
    });
  });

  it('accepts only the safe receipt jti charset and length', () => {
    expect(isSafeReceiptJti('jti_abc-123.ok:1')).toBe(true);
    expect(isSafeReceiptJti('a'.repeat(128))).toBe(true);
    expect(isSafeReceiptJti('a'.repeat(129))).toBe(false);
    expect(isSafeReceiptJti('jti with space')).toBe(false);
    expect(isSafeReceiptJti("jti';drop")).toBe(false);
  });
});

describe('lead capture copy and session flag', () => {
  it('never promises an emailed receipt or extra demo runs', () => {
    const blob = Object.values(LEAD_COPY).join('\n');
    expect(blob).not.toMatch(/email(ed)? (you )?(a |the )?receipt/i);
    expect(blob).not.toMatch(/extra (demo )?runs/i);
    expect(LEAD_COPY.limitBannerBody).toBe(
      'Uploaded PDF checks are limited in the public demo. The built-in sample scenarios still run.',
    );
    expect(LEAD_COPY.submit).toBe('Request follow-up');
  });

  it('treats saved and dismissed as hiding a second ask', () => {
    expect(leadCaptureHidesForm('saved')).toBe(true);
    expect(leadCaptureHidesForm('dismissed')).toBe(true);
    expect(leadCaptureHidesForm(null)).toBe(false);
    expect(typeof readLeadCaptureStatus).toBe('function');
    expect(typeof writeLeadCaptureStatus).toBe('function');
  });
});

describe('lead capture migration', () => {
  const sql = readFileSync('supabase/migrations/0018_polaris_leads.sql', 'utf8');

  it('creates a service-role table with RLS, unique work_email, and no public policies', () => {
    expect(sql).toContain('begin;');
    expect(sql).toContain('commit;');
    expect(sql).toContain('create table if not exists public.polaris_leads');
    expect(sql).toContain('id uuid primary key default gen_random_uuid()');
    expect(sql).toContain('unique (work_email)');
    expect(sql).toContain('work_email = lower(btrim(work_email))');
    expect(sql).toContain('char_length(work_email) <= 254');
    expect(sql).toContain('char_length(email_domain) <= 253');
    expect(sql).toContain("source in ('verdict', 'pdf_limit')");
    expect(sql).toContain("verdict is null or verdict in ('PASS', 'FAIL', 'ESCALATE')");
    expect(sql).toContain('receipt_jti is null or char_length(receipt_jti) <= 128');
    expect(sql).toContain('enable row level security');
    expect(sql).toContain('revoke all on table public.polaris_leads from public, anon, authenticated');
    expect(sql.toLowerCase()).not.toContain('create policy');
    expect(sql.toLowerCase()).not.toContain('lower(work_email)');
  });
});
