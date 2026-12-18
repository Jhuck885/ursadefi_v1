import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { PilotInput } from './pilot-request';

export class PilotStoreUnavailable extends Error {
  readonly reason: 'unconfigured' | 'failed';

  constructor(reason: 'unconfigured' | 'failed') {
    super('pilot store unavailable');
    this.name = 'PilotStoreUnavailable';
    this.reason = reason;
  }
}

export type PilotRow = PilotInput & {
  source_path: string | null;
  user_agent: string | null;
};

const DEFAULT_FROM = 'Polaris One <noreply@ursadefi.com>';
const NOTIFY_TIMEOUT_MS = 8000;
const LINE_BREAK = /[\r\n]/;

function credentials(): { url: string; key: string } {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key || !/^https:\/\//.test(url)) throw new PilotStoreUnavailable('unconfigured');
  return { url, key };
}

/** Insert one request with the service-role client. Throws when storage is not configured or the write fails. */
export async function savePilotRequest(row: PilotRow): Promise<{ id: string }> {
  const { url, key } = credentials();
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.from('polaris_pilot_requests').insert(row).select('id').single();
  if (error || !data || typeof (data as { id?: unknown }).id !== 'string') throw new PilotStoreUnavailable('failed');
  return { id: (data as { id: string }).id };
}

/**
 * Best-effort inbox notice. No-op when RESEND_API_KEY or POLARIS_PILOT_NOTIFY_EMAIL is unset.
 * Throws on a failed send so the route can log it and still return the saved request.
 */
export async function notifyPilotRequest(value: PilotInput, requestId: string): Promise<void> {
  const key = (process.env.RESEND_API_KEY || '').trim();
  const to = (process.env.POLARIS_PILOT_NOTIFY_EMAIL || '').trim();
  if (!key || !to) return;
  if (LINE_BREAK.test(key) || LINE_BREAK.test(to) || /[,;<>]/.test(to)) return;
  const from = (process.env.POLARIS_PILOT_FROM_EMAIL || DEFAULT_FROM).trim() || DEFAULT_FROM;
  if (LINE_BREAK.test(from)) return;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      reply_to: value.work_email,
      subject: 'Polaris One shadow-mode pilot request',
      text: [
        `Request ${requestId}`,
        `Company: ${value.company}`,
        `Work email: ${value.work_email}`,
        `Monthly invoice volume: ${value.monthly_invoice_volume}`,
        '',
        value.notes ?? '',
      ].join('\n'),
    }),
    signal: AbortSignal.timeout(NOTIFY_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`notify status ${response.status}`);
  }
}
