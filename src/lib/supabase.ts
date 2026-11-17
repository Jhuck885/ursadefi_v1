/**
 * Browser data access no longer uses the anon Supabase client (security work order rev2 D1).
 * All reads/writes go through the server data routes in src/app/api/data, scoped to the
 * session wallet. NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY stay defined
 * but are not used for data.
 */
import { api } from './data-client'

export interface ProfileRow {
  wallet_address: string
  public_key?: string | null
  username?: string | null
  company_name?: string | null
  contact_name?: string | null
  website?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  city_state_zip?: string | null
  country?: string | null
  ein?: string | null
  tagline?: string | null
  logo_data_url?: string | null
  updated_at?: string
  created_at?: string
}

/**
 * Create/refresh the signed-in wallet's profile row (server-side, session wallet only).
 * The address argument is only a guard; the server ignores it. Never throws.
 */
export async function upsertProfile(
  walletAddress: string,
  publicKey?: string
): Promise<{ ok: boolean; profile?: ProfileRow; error?: string }> {
  if (!walletAddress) return { ok: false, error: 'No wallet address' }
  const { data, error } = await api.saveProfile(publicKey ? { public_key: publicKey } : {})
  if (error) return { ok: false, error }
  return { ok: true, profile: data as ProfileRow }
}

/** Load the signed-in wallet's profile (server-side). */
export async function loadProfile(walletAddress: string): Promise<ProfileRow | null> {
  if (!walletAddress) return null
  const { data } = await api.getProfile()
  return (data as ProfileRow) ?? null
}
