import 'server-only';
import { DalError, db, requireWallet } from './core';

const FIELDS = ['public_key', 'username', 'company_name', 'website', 'phone', 'email', 'address', 'city_state_zip', 'country', 'ein', 'tagline', 'logo_data_url'] as const;
const MAX: Record<string, number> = { logo_data_url: 700_000 };

export async function getMyProfile() {
  const wallet = await requireWallet();
  const { data, error } = await db().from('profiles').select('*').eq('wallet_address', wallet).maybeSingle();
  if (error) throw new DalError(503, 'Profile store unavailable');
  return data ?? null;
}

/** Upsert the session wallet's profile. Only whitelisted fields; absent fields are left unchanged. */
export async function upsertMyProfile(input: Record<string, unknown>) {
  const wallet = await requireWallet();
  const row: Record<string, unknown> = { wallet_address: wallet, updated_at: new Date().toISOString() };
  for (const f of FIELDS) {
    if (input && f in input) {
      const v = input[f];
      row[f] = v === null || v === undefined || v === '' ? null : String(v).slice(0, MAX[f] ?? 500);
    }
  }
  const { data, error } = await db().from('profiles').upsert(row, { onConflict: 'wallet_address' }).select().single();
  if (error) throw new DalError(503, 'Profile store unavailable');
  return data;
}
