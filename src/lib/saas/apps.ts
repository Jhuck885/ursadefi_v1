import 'server-only';
import { randomBytes } from 'node:crypto';
import { DalError, db, requireWallet } from '../dal/core';
import {
  generateApiKey,
  generateWebhookSecret,
  hashApiKey,
  isValidApiKeyFormat,
  type SaasMode,
} from './crypto';

export interface SaasAppRecord {
  id: string;
  wallet_address: string;
  name: string;
  api_key_prefix: string;
  mode: SaasMode;
  webhook_url: string | null;
  webhook_secret?: string | null;
  max_invoice_usd: number;
  max_per_hour: number;
  max_open_per_customer: number;
  auto_waive_fee: boolean;
  active: boolean;
  created_at: string;
}

const PUBLIC_COLS =
  'id, wallet_address, name, api_key_prefix, mode, webhook_url, max_invoice_usd, max_per_hour, max_open_per_customer, auto_waive_fee, active, created_at';

const INTERNAL_COLS = `${PUBLIC_COLS}, webhook_secret`;

function isMissingAppsTable(e: unknown): boolean {
  const c = (e as { code?: string } | null)?.code;
  return c === '42P01' || c === 'PGRST205';
}

function appDbFail(e: unknown): never {
  if (isMissingAppsTable(e)) {
    throw new DalError(503, 'SaaS checkout tables missing (apply migration 0014_saas_checkout.sql)');
  }
  throw new DalError(503, 'SaaS app store unavailable');
}

/** Validate an outbound webhook URL (HTTPS required in production; localhost allowed off-prod). */
export function normalizeWebhookUrl(raw: unknown): string | null {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const s = String(raw).trim();
  if (s.length > 500) throw new DalError(400, 'Webhook URL is too long');
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new DalError(400, 'Invalid webhook URL');
  }
  const isLocal = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
  if (u.protocol === 'https:') return u.toString();
  if (u.protocol === 'http:' && isLocal && process.env.VERCEL_ENV !== 'production') {
    return u.toString();
  }
  throw new DalError(400, 'Webhook URL must use https://');
}

/**
 * Authenticate a server-to-server SaaS request via `Authorization: Bearer ursa_live_...`.
 * Fails closed (401 on invalid/inactive key, 503 if DB/0014 missing).
 */
export async function authenticateAppBearer(request: Request): Promise<SaasAppRecord> {
  const auth = request.headers.get('authorization') || '';
  const m = /^Bearer\s+(\S+)$/i.exec(auth.trim());
  const rawKey = m?.[1] || '';
  if (!isValidApiKeyFormat(rawKey)) {
    throw new DalError(401, 'Invalid or missing API key');
  }
  const keyHash = hashApiKey(rawKey);
  const { data, error } = await db()
    .from('saas_apps')
    .select(INTERNAL_COLS)
    .eq('api_key_hash', keyHash)
    .maybeSingle();
  if (error) appDbFail(error);
  const row = data as SaasAppRecord | null;
  if (!row || !row.active) {
    throw new DalError(401, 'Invalid or inactive API key');
  }
  return row;
}

export async function listMySaasApps(): Promise<SaasAppRecord[]> {
  const wallet = await requireWallet();
  const { data, error } = await db()
    .from('saas_apps')
    .select(PUBLIC_COLS)
    .eq('wallet_address', wallet)
    .order('created_at', { ascending: false });
  if (error) appDbFail(error);
  return (data ?? []) as SaasAppRecord[];
}

export async function createMySaasApp(input: Record<string, unknown>): Promise<{
  app: SaasAppRecord;
  apiKey: string;
  webhookSecret: string;
}> {
  const wallet = await requireWallet();
  const name = String(input?.name ?? '').trim().slice(0, 80);
  if (name.length < 2) throw new DalError(400, 'App name must be at least 2 characters');
  const mode: SaasMode = input?.mode === 'test' ? 'test' : 'live';
  const webhookUrl = normalizeWebhookUrl(input?.webhook_url);

  const maxInvoice = input?.max_invoice_usd === undefined ? 10000 : Number(input.max_invoice_usd);
  if (!Number.isFinite(maxInvoice) || maxInvoice < 25 || maxInvoice > 1_000_000) {
    throw new DalError(400, 'max_invoice_usd must be between $25 and $1,000,000');
  }
  const maxPerHour = input?.max_per_hour === undefined ? 60 : Math.floor(Number(input.max_per_hour));
  if (!Number.isFinite(maxPerHour) || maxPerHour < 1 || maxPerHour > 10000) {
    throw new DalError(400, 'max_per_hour must be between 1 and 10000');
  }
  const maxOpen = input?.max_open_per_customer === undefined ? 3 : Math.floor(Number(input.max_open_per_customer));
  if (!Number.isFinite(maxOpen) || maxOpen < 1 || maxOpen > 100) {
    throw new DalError(400, 'max_open_per_customer must be between 1 and 100');
  }

  const id = `app_${randomBytes(10).toString('hex')}`;
  const generated = generateApiKey(mode);
  const webhookSecret = generateWebhookSecret();

  const { data, error } = await db()
    .from('saas_apps')
    .insert({
      id,
      wallet_address: wallet,
      name,
      api_key_prefix: generated.prefix,
      api_key_hash: generated.hash,
      mode,
      webhook_url: webhookUrl,
      webhook_secret: webhookSecret,
      max_invoice_usd: Math.round(maxInvoice * 100) / 100,
      max_per_hour: maxPerHour,
      max_open_per_customer: maxOpen,
      auto_waive_fee: true,
      active: true,
    })
    .select(PUBLIC_COLS)
    .single();
  if (error) appDbFail(error);
  return {
    app: data as SaasAppRecord,
    apiKey: generated.key,
    webhookSecret,
  };
}

export async function rotateMySaasAppKey(appId: unknown): Promise<{ apiKey: string; prefix: string }> {
  const wallet = await requireWallet();
  const id = String(appId ?? '').trim();
  if (!id) throw new DalError(400, 'Missing app id');
  const { data: existing, error: e1 } = await db()
    .from('saas_apps')
    .select('id, mode')
    .eq('id', id)
    .eq('wallet_address', wallet)
    .maybeSingle();
  if (e1) appDbFail(e1);
  if (!existing) throw new DalError(404, 'App not found');
  const mode: SaasMode = (existing as { mode?: string }).mode === 'test' ? 'test' : 'live';
  const generated = generateApiKey(mode);
  const { error: e2 } = await db()
    .from('saas_apps')
    .update({
      api_key_prefix: generated.prefix,
      api_key_hash: generated.hash,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('wallet_address', wallet);
  if (e2) appDbFail(e2);
  return { apiKey: generated.key, prefix: generated.prefix };
}

export async function updateMySaasApp(
  appId: unknown,
  patch: Record<string, unknown>,
): Promise<SaasAppRecord> {
  const wallet = await requireWallet();
  const id = String(appId ?? '').trim();
  if (!id) throw new DalError(400, 'Missing app id');
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if ('webhook_url' in patch) updates.webhook_url = normalizeWebhookUrl(patch.webhook_url);
  if ('active' in patch) updates.active = Boolean(patch.active);
  if ('max_invoice_usd' in patch) {
    const v = Number(patch.max_invoice_usd);
    if (!Number.isFinite(v) || v < 25 || v > 1_000_000) throw new DalError(400, 'Invalid max_invoice_usd');
    updates.max_invoice_usd = Math.round(v * 100) / 100;
  }
  const { data, error } = await db()
    .from('saas_apps')
    .update(updates)
    .eq('id', id)
    .eq('wallet_address', wallet)
    .select(PUBLIC_COLS)
    .maybeSingle();
  if (error) appDbFail(error);
  if (!data) throw new DalError(404, 'App not found');
  return data as SaasAppRecord;
}
