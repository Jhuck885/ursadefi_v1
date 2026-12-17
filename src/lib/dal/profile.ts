import 'server-only';
import { DalError, db, requireWallet } from './core';
import { isAvatarId } from '@/lib/avatars';
import { signupToProfileRow, type SignupInput } from '@/lib/signup';
import { parseWatchOnlyXpub } from '@/lib/btc/xpub';

const FIELDS = ['public_key', 'username', 'contact_name', 'company_name', 'website', 'phone', 'email', 'address', 'city_state_zip', 'country', 'ein', 'tagline', 'logo_data_url'] as const;
const MAX: Record<string, number> = { logo_data_url: 500_000 };
export const LOGO_MAX_BYTES = 300 * 1024;
const LOGO_RE = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/;
/** Uploaded logo: png/jpeg/webp/gif data URL, decoded size <= 300KB. Rejects (never truncates). */
export function validateLogoDataUrl(v: unknown): string {
  const m = typeof v === 'string' ? LOGO_RE.exec(v) : null;
  if (!m) throw new DalError(422, 'Logo must be a PNG, JPEG, WebP or GIF image');
  const b64 = m[2];
  const bytes = Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
  if (bytes > LOGO_MAX_BYTES) throw new DalError(422, 'Logo must be 300KB or smaller');
  return v as string;
}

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
      if (f === 'logo_data_url' && !(v === null || v === undefined || v === '')) { row[f] = validateLogoDataUrl(v); continue; }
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
  // 0015 watch-only Bitcoin XPUB/ZPUB/TPUB/VPUB (never private keys).
  if (input && 'btc_xpub' in input) {
    const v = input.btc_xpub;
    if (v === null || v === undefined || String(v).trim() === '') {
      row.btc_xpub = null;
    } else {
      const cleaned = String(v).trim();
      try {
        parseWatchOnlyXpub(cleaned);
      } catch (e) {
        throw new DalError(422, (e as Error)?.message || 'Invalid watch-only Bitcoin XPUB');
      }
      row.btc_xpub = cleaned;
    }
  }
  let { data, error } = await db().from('profiles').upsert(row, { onConflict: 'wallet_address' }).select().single();
  if (error && 'btc_xpub' in row && isMissingColumn(error)) {
    console.warn('[profile] btc_xpub column missing (apply 0015_btc_rail.sql)');
    throw new DalError(503, 'Bitcoin XPUB setting requires database migration 0015');
  }
  if (error && 'contact_name' in row && isMissingColumn(error)) {
    // 0013 not applied yet: save everything else rather than fail the whole profile.
    console.warn('[profile] contact_name column missing (apply 0013_profile_contact_name.sql)');
    delete row.contact_name;
    ({ data, error } = await db().from('profiles').upsert(row, { onConflict: 'wallet_address' }).select().single());
  }
  if (error) {
    // 0007 not applied yet: the avatar column is missing. Fail clearly; reads fall back to the default bear.
    if ('avatar' in row && isMissingColumn(error)) {
      console.warn('[profile] avatar column missing (apply 0007_profile_avatar.sql)');
      throw new DalError(503, 'Avatar not available yet');
    }
    throw new DalError(503, 'Profile store unavailable');
  }
  return data;
}

function isMissingColumn(error: { code?: string } | null): boolean {
  return error?.code === '42703' || error?.code === 'PGRST204';
}

/** 409 with code has_account: this wallet already has a business profile. */
export class HasAccountError extends DalError {
  code = 'has_account';
  constructor() {
    super(409, 'This wallet already has an Ursa account.');
  }
}

/**
 * Sign-up: write a validated business profile for the session wallet, only if the wallet has no
 * account yet. The conditional update (business name and username both empty) makes the check
 * and the write one statement, so an existing profile is never overwritten.
 */
export async function createMyAccount(v: SignupInput) {
  const wallet = await requireWallet();
  if (v.logoDataUrl) validateLogoDataUrl(v.logoDataUrl);
  const client = db();
  // The row usually exists already (sign-in records public_key); make sure it does.
  const seed = await client.from('profiles').upsert({ wallet_address: wallet }, { onConflict: 'wallet_address', ignoreDuplicates: true });
  if (seed.error) throw new DalError(503, 'Profile store unavailable');
  const row: Record<string, unknown> = { ...signupToProfileRow(v), updated_at: new Date().toISOString() };
  const write = () =>
    client.from('profiles').update(row).eq('wallet_address', wallet).is('company_name', null).is('username', null).select();
  let { data, error } = await write();
  if (error && isMissingColumn(error)) {
    console.warn('[profile] contact_name column missing (apply 0013_profile_contact_name.sql)');
    delete row.contact_name;
    ({ data, error } = await write());
  }
  if (error) throw new DalError(503, 'Profile store unavailable');
  if (!data || data.length === 0) throw new HasAccountError();
  return data[0];
}
