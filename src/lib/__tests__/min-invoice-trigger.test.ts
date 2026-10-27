import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MIN_INVOICE_AMOUNT_USD } from '../constants';
import { feeCents } from '../money';

// The DB guards the $25 minimum on `total` (subtotal + fee) because no subtotal column exists.
// This pins the newest migration's threshold to the app's fee math, so a fee change without a
// matching migration fails here instead of rejecting real invoices in production.
const dir = join(process.cwd(), 'supabase', 'migrations');
const latest = readdirSync(dir)
  .filter((f) => /^\d+_.*\.sql$/.test(f))
  .sort()
  .reverse()
  .map((f) => readFileSync(join(dir, f), 'utf8'))
  .find((sql) => /invoices_min_total_on_insert/.test(sql));

function thresholds(sql: string): number[] {
  return [...sql.matchAll(/total < (\d+\.\d{2})/g)].map((m) => Math.round(Number(m[1]) * 100));
}

const totalCents = (subtotalCents: number) => subtotalCents + feeCents(subtotalCents);

describe('min invoice DB trigger matches the fee', () => {
  const sql = latest ?? '';
  const ts = thresholds(sql);

  it('newest migration defines both functions with one threshold', () => {
    expect(sql).toMatch(/invoices_min_total_on_insert/);
    expect(sql).toMatch(/invoices_min_total_on_update/);
    expect(ts.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ts).size).toBe(1);
  });

  it('a $25.00 subtotal passes (25.125 before rounding)', () => {
    const t = totalCents(MIN_INVOICE_AMOUNT_USD * 100);
    expect(t).toBeGreaterThanOrEqual(ts[0]);
    // Both roundings of 25.125 clear the threshold.
    expect(2512).toBeGreaterThanOrEqual(ts[0]);
    expect(2513).toBeGreaterThanOrEqual(ts[0]);
  });

  it('a $24.99 subtotal is rejected', () => {
    expect(totalCents(MIN_INVOICE_AMOUNT_USD * 100 - 1)).toBeLessThan(ts[0]);
  });

  it('the threshold is 25.12 at 0.5%', () => {
    expect(ts[0]).toBe(2512);
    expect(totalCents(2500)).toBe(2513);
    expect(totalCents(2499)).toBe(2511);
  });
});
