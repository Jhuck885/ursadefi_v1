import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Returns a server-only Supabase admin client when SUPABASE_URL and a service-role
 * secret key are configured, or null otherwise. Reads env at call time so tests
 * and unconfigured environments fail closed without crashing on import.
 */
export function polarisAdminClient(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key || !/^https:\/\//.test(url)) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
