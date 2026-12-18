import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { PILOT_RATE_LIMIT, consumePilotRateLimit, resetPilotRateLimit } from './pilot-rate-limit';
import { validatePilotRequest } from './pilot-request';

const valid = {
  work_email: 'ap@example.com',
  company: 'Northwind Goods',
  monthly_invoice_volume: '500-5,000',
  notes: 'Rail: stablecoin.\nAgent stack noted.',
};

describe('validatePilotRequest', () => {
  it('accepts a trimmed request and keeps notes', () => {
    const checked = validatePilotRequest({ ...valid, company: '  Northwind Goods  ', work_email: ' ap@example.com ' });
    expect(checked.kind).toBe('valid');
    if (checked.kind !== 'valid') return;
    expect(checked.value).toEqual({
      work_email: 'ap@example.com',
      company: 'Northwind Goods',
      monthly_invoice_volume: '500-5,000',
      notes: 'Rail: stablecoin.\nAgent stack noted.',
    });
  });

  it('accepts each monthly volume and an omitted note', () => {
    for (const monthly_invoice_volume of ['<500', '500-5,000', '5,000+']) {
      const checked = validatePilotRequest({ ...valid, monthly_invoice_volume, notes: '   ' });
      expect(checked.kind).toBe('valid');
      if (checked.kind !== 'valid') continue;
      expect(checked.value.notes).toBeNull();
      expect(checked.value.monthly_invoice_volume).toBe(monthly_invoice_volume);
    }
  });

  it('rejects missing fields, a bad volume, and an over-long note', () => {
    expect(validatePilotRequest({}).kind).toBe('invalid');
    const volume = validatePilotRequest({ ...valid, monthly_invoice_volume: '100' });
    expect(volume.kind).toBe('invalid');
    if (volume.kind === 'invalid') expect(volume.fields.monthly_invoice_volume).toBeTruthy();
    const notes = validatePilotRequest({ ...valid, notes: 'x'.repeat(1001) });
    expect(notes.kind).toBe('invalid');
    if (notes.kind === 'invalid') expect(notes.fields.notes).toMatch(/1000/);
  });

  it('rejects CR/LF and header-injection characters', () => {
    const cases = [
      { ...valid, company: 'Northwind\r\nBcc: evil@example.com' },
      { ...valid, company: 'Northwind\nGoods' },
      { ...valid, work_email: 'ap@example.com\r\nBcc: evil@example.com' },
      { ...valid, work_email: 'ap@example.com,other@example.com' },
      { ...valid, work_email: 'ap@example.com;other@example.com' },
      { ...valid, work_email: 'Ann <ap@example.com>' },
      { ...valid, work_email: 'ap@example.com>' },
    ];
    for (const body of cases) {
      const checked = validatePilotRequest(body);
      expect(checked.kind).toBe('invalid');
    }
    const company = validatePilotRequest(cases[0]);
    expect(company.kind).toBe('invalid');
    if (company.kind === 'invalid') expect(company.fields.company).toMatch(/line breaks/);
  });

  it('drops a filled honeypot before other checks', () => {
    expect(validatePilotRequest({ ...valid, website: 'https://spam.example' }).kind).toBe('honeypot');
    expect(validatePilotRequest({ website: 'x' }).kind).toBe('honeypot');
    expect(validatePilotRequest({ ...valid, website: '   ' }).kind).toBe('valid');
  });

  it('rejects unexpected fields and non-objects', () => {
    expect(validatePilotRequest({ ...valid, name: 'Ada' }).kind).toBe('invalid');
    expect(validatePilotRequest([]).kind).toBe('invalid');
    expect(validatePilotRequest(null).kind).toBe('invalid');
  });
});

describe('pilot rate limit', () => {
  it('returns retry-after after the bounded window is full', () => {
    resetPilotRateLimit();
    const start = 1_700_000_000_000;
    for (let i = 0; i < PILOT_RATE_LIMIT.max; i += 1) {
      expect(consumePilotRateLimit('203.0.113.9', start + i).ok).toBe(true);
    }
    const blocked = consumePilotRateLimit('203.0.113.9', start + 10);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.retryAfterSec).toBeGreaterThan(0);
    expect(consumePilotRateLimit('203.0.113.10', start + 10).ok).toBe(true);
    expect(consumePilotRateLimit('203.0.113.9', start + PILOT_RATE_LIMIT.windowMs + 1).ok).toBe(true);
    resetPilotRateLimit();
  });
});

describe('pilot request migration', () => {
  const sql = readFileSync('supabase/migrations/0015_polaris_pilot_requests.sql', 'utf8');

  it('creates the service-role table with RLS and no public policies', () => {
    expect(sql).toContain('create table if not exists public.polaris_pilot_requests');
    expect(sql).toContain('id uuid primary key default gen_random_uuid()');
    expect(sql).toContain("'<500', '500-5,000', '5,000+'");
    expect(sql).toContain('enable row level security');
    expect(sql).toContain('revoke all on table public.polaris_pilot_requests from public, anon, authenticated');
    expect(sql.toLowerCase()).not.toContain('create policy');
    expect(sql.toLowerCase()).not.toContain('grant ');
  });
});
