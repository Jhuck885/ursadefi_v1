import 'server-only';
import { randomBytes } from 'node:crypto';
import { DalError, db } from '../dal/core';
import { newDestinationTag, newPayToken } from '../dal/invoices';
import { calcPlatformFee, validateInvoiceAmount } from '../constants';
import { centsToUsd, feeCents, lineCents, toCents } from '../money';
import { AuthStoreUnavailable, consumeAttempt } from '../auth-store';
import type { SaasAppRecord } from './apps';

const IDEMPOTENCY_RX = /^[A-Za-z0-9_.:-]{8,128}$/;

export interface CheckoutSessionOutput {
  session_id: string;
  invoice_id: string;
  status: string;
  mode: 'live' | 'test';
  amount_subtotal_usd: number;
  amount_fee_usd: number;
  amount_total_usd: number;
  expires_at: string;
  checkout_url: string;
  replayed: boolean;
}

function validateRedirectUrl(raw: unknown, label: string): string | null {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const s = String(raw).trim();
  if (s.length > 500) throw new DalError(400, `${label} is too long`);
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new DalError(400, `Invalid ${label}`);
  }
  const isLocal = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
  if (u.protocol === 'https:') return u.toString();
  if (u.protocol === 'http:' && isLocal && process.env.VERCEL_ENV !== 'production') {
    return u.toString();
  }
  throw new DalError(400, `${label} must use https://`);
}

function buildCheckoutUrl(origin: string, invoiceId: string, payToken: string): string {
  const base = origin.replace(/\/+$/, '');
  return `${base}/pay/${encodeURIComponent(invoiceId)}#t=${encodeURIComponent(payToken)}`;
}

/**
 * Create (or replay by Idempotency-Key) a per-transaction SaaS Checkout Session backed by an invoice.
 * Enforces: $25 minimum floor, per-app max ceiling, per-app hourly cap, per-customer open cap, and TTL.
 */
export async function createCheckoutSession(
  app: SaasAppRecord,
  input: Record<string, unknown>,
  origin: string,
  idempotencyKeyHeader: string | null,
): Promise<CheckoutSessionOutput> {
  const idemKey = String(idempotencyKeyHeader ?? input?.idempotency_key ?? '').trim();
  if (!IDEMPOTENCY_RX.test(idemKey)) {
    throw new DalError(400, 'Missing or invalid Idempotency-Key header (8-128 safe chars)');
  }

  // 1. Replay check before consuming rate-limit budget.
  const { data: existing, error: exErr } = await db()
    .from('invoices')
    .select('id, status, pay_token, total, items, expires_at')
    .eq('app_id', app.id)
    .eq('idempotency_key', idemKey)
    .maybeSingle();
  if (exErr) throw new DalError(503, 'Checkout lookup failed');
  if (existing) {
    const row = existing as {
      id: string;
      status?: string | null;
      pay_token?: string | null;
      total?: number | string | null;
      items?: Array<{ qty?: number; price?: number }> | null;
      expires_at?: string | null;
    };
    const items = Array.isArray(row.items) ? row.items : [];
    const subCents = items.reduce((s, i) => s + lineCents(Number(i?.qty ?? 1), toCents(i?.price) ?? 0), 0);
    const fCents = feeCents(subCents);
    const totCents = toCents(row.total) ?? subCents + fCents;
    return {
      session_id: String(row.id),
      invoice_id: String(row.id),
      status: String(row.status || 'sent'),
      mode: app.mode,
      amount_subtotal_usd: centsToUsd(subCents),
      amount_fee_usd: centsToUsd(fCents),
      amount_total_usd: centsToUsd(totCents),
      expires_at: String(row.expires_at || ''),
      checkout_url: buildCheckoutUrl(origin, String(row.id), String(row.pay_token)),
      replayed: true,
    };
  }

  // 2. Validate customer & URLs.
  const customerId = String(input?.external_customer_id ?? input?.customer_id ?? '').trim().slice(0, 128);
  if (!customerId) throw new DalError(400, 'external_customer_id is required');
  const customerEmail = input?.customer_email ? String(input.customer_email).trim().slice(0, 200) : null;
  const successUrl = validateRedirectUrl(input?.success_url, 'success_url');
  const cancelUrl = validateRedirectUrl(input?.cancel_url, 'cancel_url');
  const description = input?.description ? String(input.description).trim().slice(0, 1000) : null;

  // 3. Server-side item & subtotal calculation + $25 floor + app ceiling.
  let items: Array<{ desc: string; qty: number; price: number }> = [];
  if (Array.isArray(input?.items) && input.items.length > 0) {
    items = input.items.slice(0, 50).map((raw) => {
      const i = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      return {
        desc: String(i.desc ?? 'SaaS purchase').trim().slice(0, 500) || 'SaaS purchase',
        qty: Number(i.qty ?? 1),
        price: Number(i.price),
      };
    });
  } else if (input?.subtotal_usd !== undefined) {
    items = [
      {
        desc: description || `${app.name} transaction`,
        qty: 1,
        price: Number(input.subtotal_usd),
      },
    ];
  } else {
    throw new DalError(400, 'Provide items or subtotal_usd');
  }

  let subCents = 0;
  for (const it of items) {
    const pCents = toCents(it.price);
    if (!Number.isFinite(it.qty) || it.qty <= 0 || it.qty > 1e6 || pCents === null) {
      throw new DalError(400, 'Invalid line item quantity or price');
    }
    subCents += lineCents(it.qty, pCents);
  }
  const subtotalUsd = centsToUsd(subCents);
  const minErr = validateInvoiceAmount(subtotalUsd);
  if (minErr) throw new DalError(400, minErr);
  if (subtotalUsd > Number(app.max_invoice_usd)) {
    throw new DalError(400, `Invoice exceeds app max_invoice_usd ($${Number(app.max_invoice_usd).toFixed(2)})`);
  }

  const feeUsd = calcPlatformFee(subtotalUsd);
  const totalUsd = centsToUsd(subCents + feeCents(subCents));

  // 4. Rogue-agent guardrails: per-app hourly limit + per-customer open-invoice cap.
  try {
    const rl = await consumeAttempt(`saas_checkout:${app.id}`, {
      max: app.max_per_hour,
      windowSec: 3600,
      lockoutSec: 300,
    });
    if (!rl.ok) {
      throw new DalError(429, 'App checkout rate limit exceeded');
    }
  } catch (e) {
    if (e instanceof DalError) throw e;
    if (e instanceof AuthStoreUnavailable) throw new DalError(503, 'Rate limit store unavailable');
    throw e;
  }

  const { data: openRows, error: openErr } = await db()
    .from('invoices')
    .select('id, expires_at')
    .eq('app_id', app.id)
    .eq('external_customer_id', customerId)
    .in('status', ['sent', 'overdue']);
  if (openErr) throw new DalError(503, 'Checkout capacity check failed');
  const nowMs = Date.now();
  const activeOpenCount = (openRows ?? []).filter((r: { expires_at?: string | null }) => !r.expires_at || Date.parse(String(r.expires_at)) > nowMs).length;
  if (activeOpenCount >= app.max_open_per_customer) {
    throw new DalError(429, 'Too many open unpaid checkout sessions for this customer');
  }

  // 5. Short TTL (default 30 min, clamped 5..1440 min).
  const ttlMinRaw = input?.expires_in_minutes === undefined ? 30 : Number(input.expires_in_minutes);
  const ttlMin = Number.isFinite(ttlMinRaw) ? Math.min(1440, Math.max(5, Math.round(ttlMinRaw))) : 30;
  const expiresAt = new Date(nowMs + ttlMin * 60_000).toISOString();

  // 6. Persist invoice in 'sent' state with pay_token + destination_tag.
  const invoiceId = `INV-SAAS-${nowMs.toString(36).toUpperCase()}-${randomBytes(4).toString('hex').toUpperCase()}`;
  const payToken = newPayToken();
  const metadata =
    input?.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata)
      ? input.metadata
      : null;

  const baseRow = {
    id: invoiceId,
    wallet_address: app.wallet_address,
    from_name: app.name,
    to_name: customerEmail || customerId,
    items,
    total: totalUsd,
    xrp_amount: null,
    receiver: app.wallet_address,
    due_date: expiresAt.slice(0, 10),
    description,
    status: 'sent',
    pay_token: payToken,
    app_id: app.id,
    external_customer_id: customerId,
    idempotency_key: idemKey,
    checkout_metadata: metadata,
    success_url: successUrl,
    cancel_url: cancelUrl,
    expires_at: expiresAt,
  };

  let insertErr: { code?: string } | null = null;
  for (let i = 0; i < 4; i++) {
    const { error } = await db().from('invoices').insert([{ ...baseRow, destination_tag: newDestinationTag() }]);
    insertErr = error;
    if (!error) break;
    if (error.code === '23505' && /destination_tag/i.test(JSON.stringify(error))) continue;
    break;
  }
  if (insertErr) {
    if (insertErr.code === '23505') {
      throw new DalError(409, 'Checkout idempotency conflict, retry request');
    }
    throw new DalError(503, 'Could not create checkout session');
  }

  return {
    session_id: invoiceId,
    invoice_id: invoiceId,
    status: 'sent',
    mode: app.mode,
    amount_subtotal_usd: subtotalUsd,
    amount_fee_usd: feeUsd,
    amount_total_usd: totalUsd,
    expires_at: expiresAt,
    checkout_url: buildCheckoutUrl(origin, invoiceId, payToken),
    replayed: false,
  };
}

export async function getCheckoutSessionForApp(app: SaasAppRecord, sessionId: unknown): Promise<Record<string, unknown>> {
  const id = String(sessionId ?? '').trim().slice(0, 128);
  if (!id) throw new DalError(400, 'Missing session id');
  const { data, error } = await db()
    .from('invoices')
    .select('id, status, total, settlement_rail, external_customer_id, checkout_metadata, expires_at, payment_tx_hash, fiat_session_id, fiat_payment_intent_id, refunded_at, disputed_at, created_at')
    .eq('id', id)
    .eq('app_id', app.id)
    .maybeSingle();
  if (error) throw new DalError(503, 'Checkout lookup failed');
  if (!data) throw new DalError(404, 'Checkout session not found');
  return data as Record<string, unknown>;
}
