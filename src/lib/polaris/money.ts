/** Integer minor units only. One cent is 1. There is no floating-point money path. */

export function isMinorUnit(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function formatMinor(amountMinor: number): string {
  if (!isMinorUnit(amountMinor)) {
    throw new Error('amount_minor must be a safe integer');
  }
  const negative = amountMinor < 0;
  const abs = Math.abs(amountMinor);
  const cents = abs % 100;
  const whole = Math.floor(abs / 100);
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}${grouped}.${cents.toString().padStart(2, '0')}`;
}

export function formatMoney(amountMinor: number, currency: string): string {
  return `${formatMinor(amountMinor)} ${currency}`;
}

export type LineItem = {
  description: string;
  qty: number;
  unit_price_minor: number;
  amount_minor: number;
};

/** qty × unit price must equal the line amount, and the lines must sum exactly. */
export function sumLineAmounts(lines: LineItem[]): { ok: true; total: number } | { ok: false; reason: string } {
  let total = 0;
  for (const line of lines) {
    if (!isMinorUnit(line.qty) || line.qty <= 0) return { ok: false, reason: 'qty' };
    if (!isMinorUnit(line.unit_price_minor) || line.unit_price_minor < 0) return { ok: false, reason: 'unit_price_minor' };
    if (!isMinorUnit(line.amount_minor) || line.amount_minor < 0) return { ok: false, reason: 'amount_minor' };
    const expected = line.qty * line.unit_price_minor;
    if (!isMinorUnit(expected) || expected !== line.amount_minor) return { ok: false, reason: 'line_math' };
    total += line.amount_minor;
    if (!isMinorUnit(total)) return { ok: false, reason: 'total_overflow' };
  }
  return { ok: true, total };
}

export function overBy(amountMinor: number, capMinor: number): number {
  if (!isMinorUnit(amountMinor) || !isMinorUnit(capMinor)) {
    throw new Error('caps must be safe integers');
  }
  return amountMinor > capMinor ? amountMinor - capMinor : 0;
}
