import 'server-only';
import { DalError, db, requireWallet } from './core';
import { isAvatarId } from '@/lib/avatars';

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
  // avatar: whitelisted preset id only (also enforced by the 0007 CHECK constraint); null resets to default.
  if (input && 'avatar' in input) {
    const v = input.avatar;
    if (v === null || v === '') row.avatar = null;
    else if (isAvatarId(v)) row.avatar = v;
    else throw new DalError(400, 'Unknown avatar');
  }
  const { data, error } = await db().from('profiles').upsert(row, { onConflict: 'wallet_address' }).select().single();
  if (error) {
    // 0007 not applied yet: the avatar column is missing. Fail clearly; reads fall back to the default bear.
    if ('avatar' in row && (error.code === '42703' || error.code === 'PGRST204')) {
      console.warn('[profile] avatar column missing (apply 0007_profile_avatar.sql)');
      throw new DalError(503, 'Avatar not available yet');
    }
    throw new DalError(503, 'Profile store unavailable');
  }
  return data;
}
