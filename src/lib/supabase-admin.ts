import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { serverEnv } from './env.server';

let admin: SupabaseClient | null = null;

/** Server-only Supabase client using the secret key. Bypasses RLS: never expose to the browser. */
export function getSupabaseAdmin(): SupabaseClient {
  if (!admin) {
    admin = createClient(serverEnv.supabaseUrl(), serverEnv.supabaseSecretKey(), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return admin;
}
