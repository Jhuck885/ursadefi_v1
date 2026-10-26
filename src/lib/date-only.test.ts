process.env.TZ = 'America/Chicago';
import { describe, it, expect } from 'vitest';
import { parseDateOnly, isPastDue, fmtDueDate } from './date-only';

describe('date-only due dates (America/Chicago)', () => {
  it('runs in Chicago time', () => {
    expect(new Date('2026-07-01T12:00:00Z').getTimezoneOffset()).toBe(300); // CDT
    expect(new Date('2026-12-01T12:00:00Z').getTimezoneOffset()).toBe(360); // CST (2026-11-01 is the DST change day)
  });
  it('shows 2026-11-01 as "Nov 1", not Oct 31', () => {
    expect(fmtDueDate('2026-11-01')).toBe('Nov 1');
    expect(fmtDueDate('2026-10-22')).toBe('Oct 22');
    const d = parseDateOnly('2026-11-01');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 10, 1, 0]);
  });
  it('does not flip to overdue at 6 PM the evening before, nor on the due date itself', () => {
    expect(isPastDue('2026-11-01', new Date(2026, 9, 31, 18, 0))).toBe(false);
    expect(isPastDue('2026-11-01', new Date(2026, 9, 31, 23, 59))).toBe(false);
    expect(isPastDue('2026-11-01', new Date(2026, 10, 1, 23, 59))).toBe(false);
  });
  it('is overdue the day after the due date', () => {
    expect(isPastDue('2026-11-01', new Date(2026, 10, 2, 0, 0))).toBe(true);
    expect(isPastDue('2026-11-01', new Date(2026, 10, 2, 9, 0))).toBe(true);
  });
  it('sorts date-only strings by local calendar day', () => {
    const order = ['2026-11-08', '2026-11-01', '2026-10-22'].sort((a, b) => parseDateOnly(a).getTime() - parseDateOnly(b).getTime());
    expect(order).toEqual(['2026-10-22', '2026-11-01', '2026-11-08']);
  });
  it('treats full datetime strings exactly as before', () => {
    for (const s of ['2026-11-01T00:00:00Z', '2026-11-01T15:30:00-05:00', '2026-11-01T10:00:00']) {
      expect(parseDateOnly(s).getTime()).toBe(new Date(s).getTime());
      expect(fmtDueDate(s)).toBe(new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
    }
    const now = new Date('2026-11-01T03:00:00Z');
    expect(isPastDue('2026-11-01T00:00:00Z', now)).toBe(new Date('2026-11-01T00:00:00Z') < now);
    expect(isPastDue('2026-11-01T06:00:00Z', now)).toBe(false);
    expect(Number.isNaN(parseDateOnly('not a date').getTime())).toBe(true);
  });
});
