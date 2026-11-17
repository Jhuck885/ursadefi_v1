import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';

vi.mock('server-only', () => ({}));

// Fake profiles table: one row per wallet. update() honours the .is(col, null) guards.
const table = new Map<string, Record<string, unknown>>();
let missingContactColumn = false;
const calls: string[] = [];
function fakeDb() {
  return {
    from: () => ({
      upsert: (row: Record<string, unknown>, opts: { ignoreDuplicates?: boolean }) => {
        calls.push('upsert');
        const w = row.wallet_address as string;
        if (!(opts?.ignoreDuplicates && table.has(w))) table.set(w, { ...(table.get(w) || {}), ...row });
        return Promise.resolve({ error: null });
      },
      update: (row: Record<string, unknown>) => {
        const guards: string[] = [];
        let wallet = '';
        const q = {
          eq: (_c: string, v: string) => ((wallet = v), q),
          is: (c: string) => (guards.push(c), q),
          select: () => {
            calls.push('update');
            if (missingContactColumn && 'contact_name' in row) return Promise.resolve({ data: null, error: { code: 'PGRST204' } });
            const cur = table.get(wallet);
            if (!cur || guards.some((g) => cur[g] != null)) return Promise.resolve({ data: [], error: null });
            const next = { ...cur, ...row };
            table.set(wallet, next);
            return Promise.resolve({ data: [next], error: null });
          },
        };
        return q;
      },
    }),
  };
}

vi.mock('@/lib/dal/core', () => ({
  DalError: class extends Error {
    constructor(public status: number, m: string) {
      super(m);
    }
  },
  db: () => fakeDb(),
  requireWallet: async () => 'rTESTWALLET',
}));

import { validateSignup, validateSignupField, signupToProfileRow, hasAccount, EMPTY_SIGNUP, INVOICE_CURRENCIES } from '@/lib/signup';
import { createMyAccount } from '@/lib/dal/profile';

const good = {
  companyName: 'Test Co 9999997', contactName: 'Test Person', email: 'billing@example.com', phone: '',
  address: '1 Test St', cityStateZip: 'Dallas, TX 75218', country: 'United States', logoDataUrl: '',
};

describe('sign-up validation (shared browser + server)', () => {
  it('accepts a complete form and trims', () => {
    const r = validateSignup({ ...good, companyName: '  Test Co  ', extra: 'ignored' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.companyName).toBe('Test Co');
      expect(Object.keys(r.value)).not.toContain('extra');
    }
  });
  it('names every missing required field with copy that says what to fix', () => {
    const r = validateSignup({});
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.errors).sort()).toEqual(['address', 'cityStateZip', 'companyName', 'contactName', 'country', 'email'].sort());
      expect(r.errors.companyName).toBe('Enter a business name.');
      expect(r.errors.email).toBe('Enter a valid email, like billing@yourcompany.com.');
    }
  });
  it('phone is optional but checked when given', () => {
    expect(validateSignupField('phone', '')).toBeUndefined();
    expect(validateSignupField('phone', '+1 (555) 000-0000')).toBeUndefined();
    expect(validateSignupField('phone', 'call me')).toMatch(/phone/);
  });
  it('rejects bad email, over-long fields, non-string values', () => {
    expect(validateSignupField('email', 'nope')).toBeTruthy();
    expect(validateSignupField('companyName', 'x'.repeat(201))).toBeTruthy();
    expect(validateSignupField('companyName', 42)).toBeTruthy();
  });
  it('logo: same types and 300 KB limit as /profile; svg refused', () => {
    expect(validateSignupField('logoDataUrl', 'data:image/png;base64,AAAA')).toBeUndefined();
    expect(validateSignupField('logoDataUrl', 'data:image/svg+xml;base64,AAAA')).toMatch(/PNG/);
    const big = 'data:image/png;base64,' + 'A'.repeat(Math.ceil((300 * 1024 + 3) / 3) * 4);
    expect(validateSignupField('logoDataUrl', big)).toMatch(/300 KB/);
  });
  it('starts blank (no placeholder business data); USD is the only invoice currency', () => {
    expect(Object.values(EMPTY_SIGNUP).every((v) => v === '')).toBe(true);
    expect(INVOICE_CURRENCIES).toEqual(['USD']);
  });
  it('maps 1:1 onto the profiles columns /profile uses', () => {
    expect(signupToProfileRow(good)).toEqual({
      company_name: 'Test Co 9999997', contact_name: 'Test Person', email: 'billing@example.com', phone: null,
      address: '1 Test St', city_state_zip: 'Dallas, TX 75218', country: 'United States', logo_data_url: null,
    });
  });
  it('hasAccount: business name or username', () => {
    expect(hasAccount(null)).toBe(false);
    expect(hasAccount({ company_name: ' ', username: null })).toBe(false);
    expect(hasAccount({ company_name: 'X' })).toBe(true);
    expect(hasAccount({ username: 'x' })).toBe(true);
  });
});

describe('createMyAccount', () => {
  beforeEach(() => {
    table.clear();
    calls.length = 0;
    missingContactColumn = false;
  });
  it('creates the profile for the session wallet when it has none', async () => {
    table.set('rTESTWALLET', { wallet_address: 'rTESTWALLET', public_key: null });
    const row = await createMyAccount(good);
    expect(row).toMatchObject({ wallet_address: 'rTESTWALLET', company_name: 'Test Co 9999997', contact_name: 'Test Person' });
  });
  it('seeds the row if sign-in has not written it yet', async () => {
    await createMyAccount(good);
    expect(table.get('rTESTWALLET')).toMatchObject({ company_name: 'Test Co 9999997' });
  });
  it('never overwrites an existing account: 409 has_account, row unchanged', async () => {
    table.set('rTESTWALLET', { wallet_address: 'rTESTWALLET', company_name: 'Existing LLC', email: 'old@example.com' });
    await expect(createMyAccount(good)).rejects.toMatchObject({ status: 409, code: 'has_account' });
    expect(table.get('rTESTWALLET')).toEqual({ wallet_address: 'rTESTWALLET', company_name: 'Existing LLC', email: 'old@example.com' });
  });
  it('username alone also counts as an account', async () => {
    table.set('rTESTWALLET', { wallet_address: 'rTESTWALLET', username: 'handle' });
    await expect(createMyAccount(good)).rejects.toMatchObject({ status: 409 });
  });
  it('0013 not applied: saves everything except contact_name', async () => {
    missingContactColumn = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const row = await createMyAccount(good);
    expect(row).toMatchObject({ company_name: 'Test Co 9999997' });
    expect(row).not.toHaveProperty('contact_name');
    // The warning names the migration only; never the submitted values.
    expect(String(warn.mock.calls[0][0])).not.toMatch(/Test|example/);
    warn.mockRestore();
  });
});

describe('entry points', () => {
  it('logged-out CTAs say Login; the real Xaman button keeps its name', () => {
    const shell = readFileSync('src/components/layout/ClientShell.tsx', 'utf8');
    const side = readFileSync('src/components/layout/LeftSidebar.tsx', 'utf8');
    const inv = readFileSync('src/app/invoices/page.tsx', 'utf8');
    for (const s of [shell, side, inv]) expect(s).not.toMatch(/Connect with Xaman/);
    expect(shell).toContain('href="/signup"');
    expect(readFileSync('src/components/XRPLConnect.tsx', 'utf8')).toContain("'Connect with Xaman'");
  });
  it('the sign-up route never logs the request body', () => {
    const r = readFileSync('src/app/api/signup/route.ts', 'utf8');
    expect(r).not.toMatch(/console\.(log|info|warn|error)\(/);
  });
});
