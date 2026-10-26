/**
 * Due dates are stored as date-only strings (YYYY-MM-DD, from <input type="date">).
 * `new Date('2026-11-01')` reads that as midnight UTC, which is the evening of Oct 31 in US time zones.
 * These helpers read date-only strings as local calendar dates; any other string parses as before.
 */

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Local midnight for YYYY-MM-DD; `new Date(s)` for anything else (full datetimes unchanged). */
export function parseDateOnly(s: string): Date {
  const m = DATE_ONLY.exec(s);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(s);
}

/** Overdue: a date-only due date is before local today; a full datetime is before now (as before). */
export function isPastDue(due: string, now: Date = new Date()): boolean {
  if (DATE_ONLY.test(due)) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return parseDateOnly(due) < today;
  }
  return new Date(due) < now;
}

/** "Nov 1" for the rail's Outstanding list. */
export function fmtDueDate(due: string): string {
  return parseDateOnly(due).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
