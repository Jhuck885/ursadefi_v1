import 'server-only';
import { db } from '../dal/core';
import { signUrsaWebhookPayload } from './crypto';

export type UrsaWebhookEventType =
  | 'checkout.session.completed'
  | 'invoice.paid'
  | 'payment.refunded'
  | 'charge.disputed';

export interface SaasWebhookEvent {
  type: UrsaWebhookEventType;
  invoiceId: string;
  eventRef: string;
  settlementRail: string;
  amountTotalUsd: number;
  externalRef?: string | null;
}

const BACKOFF_SEC = [30, 120, 600, 3600, 21600];

/**
 * Persist and attempt immediate signed delivery of an outbound webhook for a SaaS invoice.
 * Never throws: if the invoice has no app_id or the target is down, the delivery row stays
 * queued in `webhook_deliveries` for retry without blocking payment confirmation.
 */
export async function dispatchSaasWebhook(ev: SaasWebhookEvent): Promise<void> {
  try {
    const { data: inv, error: invErr } = await db()
      .from('invoices')
      .select('id, app_id, external_customer_id, checkout_metadata, total, status, settlement_rail, payment_tx_hash, fiat_session_id, fiat_payment_intent_id')
      .eq('id', ev.invoiceId)
      .maybeSingle();
    if (invErr || !inv) return;
    const row = inv as {
      id: string;
      app_id?: string | null;
      external_customer_id?: string | null;
      checkout_metadata?: unknown;
      total?: number | string | null;
      status?: string | null;
      settlement_rail?: string | null;
      payment_tx_hash?: string | null;
      fiat_session_id?: string | null;
      fiat_payment_intent_id?: string | null;
    };
    const appId = row.app_id ? String(row.app_id) : '';
    if (!appId) return;

    const { data: app, error: appErr } = await db()
      .from('saas_apps')
      .select('id, mode, webhook_url, webhook_secret, active')
      .eq('id', appId)
      .maybeSingle();
    if (appErr || !app) return;
    const appRow = app as { id: string; mode: string; webhook_url?: string | null; webhook_secret?: string | null; active?: boolean };
    if (!appRow.active || !appRow.webhook_url || !appRow.webhook_secret) return;

    const idempotencyKey = `${appId}:${ev.invoiceId}:${ev.type}:${ev.eventRef}`;
    const payload = {
      id: `evt_${ev.invoiceId}_${ev.type}`,
      type: ev.type,
      mode: appRow.mode,
      created_at: new Date().toISOString(),
      data: {
        session_id: ev.invoiceId,
        invoice_id: ev.invoiceId,
        status: row.status ?? null,
        amount_total_usd: ev.amountTotalUsd,
        settlement_rail: ev.settlementRail,
        external_customer_id: row.external_customer_id ?? null,
        metadata: row.checkout_metadata ?? null,
        payment_tx_hash: row.payment_tx_hash ?? null,
        fiat_session_id: row.fiat_session_id ?? null,
        fiat_payment_intent_id: row.fiat_payment_intent_id ?? null,
        external_ref: ev.externalRef ?? null,
      },
    };

    const { data: inserted, error: insErr } = await db()
      .from('webhook_deliveries')
      .upsert(
        {
          app_id: appId,
          invoice_id: ev.invoiceId,
          event_type: ev.type,
          idempotency_key: idempotencyKey,
          payload,
          attempts: 0,
        },
        { onConflict: 'idempotency_key', ignoreDuplicates: true },
      )
      .select('id, attempts, delivered_at')
      .maybeSingle();

    if (insErr || !inserted || (inserted as { delivered_at?: string | null }).delivered_at) return;

    await attemptWebhookPost({
      deliveryId: String((inserted as { id: string }).id),
      attempts: Number((inserted as { attempts?: number }).attempts ?? 0),
      webhookUrl: appRow.webhook_url,
      webhookSecret: appRow.webhook_secret,
      eventType: ev.type,
      payload,
    });
  } catch (e) {
    console.warn('[saas-webhook] dispatch error:', (e as Error)?.message);
  }
}

async function attemptWebhookPost(args: {
  deliveryId: string;
  attempts: number;
  webhookUrl: string;
  webhookSecret: string;
  eventType: string;
  payload: unknown;
}): Promise<boolean> {
  const rawBody = JSON.stringify(args.payload);
  const sig = signUrsaWebhookPayload(rawBody, args.webhookSecret);
  const nextAttempts = args.attempts + 1;
  let statusCode: number | null = null;
  let errMsg: string | null = null;
  let ok = false;

  try {
    const res = await fetch(args.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Ursa-Signature': sig,
        'Ursa-Event': args.eventType,
        'Ursa-Delivery-Id': args.deliveryId,
      },
      body: rawBody,
      signal: AbortSignal.timeout(5000),
    });
    statusCode = res.status;
    ok = res.ok;
    if (!ok) errMsg = `HTTP ${res.status}`;
  } catch (e) {
    errMsg = ((e as Error)?.message || 'fetch failed').slice(0, 240);
  }

  const delay = BACKOFF_SEC[Math.min(nextAttempts - 1, BACKOFF_SEC.length - 1)];
  await db()
    .from('webhook_deliveries')
    .update(
      ok
        ? {
            attempts: nextAttempts,
            last_status: statusCode,
            last_error: null,
            delivered_at: new Date().toISOString(),
          }
        : {
            attempts: nextAttempts,
            last_status: statusCode,
            last_error: errMsg,
            next_attempt_at: new Date(Date.now() + delay * 1000).toISOString(),
          },
    )
    .eq('id', args.deliveryId);

  return ok;
}
