import { NextResponse } from 'next/server';
import { errorStatus } from '@/lib/dal/core';
import { authenticateAppBearer } from '@/lib/saas/apps';
import { createCheckoutSession } from '@/lib/saas/checkout';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

/**
 * Server-to-server per-transaction Checkout Session creation.
 * Authenticated via `Authorization: Bearer ursa_live_...` + `Idempotency-Key` header.
 */
export async function POST(request: Request) {
  try {
    const app = await authenticateAppBearer(request);
    const body = await request.json().catch(() => ({}));
    const origin = new URL(request.url).origin;
    const idempotencyKey = request.headers.get('idempotency-key');
    const session = await createCheckoutSession(app, body && typeof body === 'object' ? body : {}, origin, idempotencyKey);
    return NextResponse.json(session, { status: session.replayed ? 200 : 201, headers });
  } catch (e) {
    const status = errorStatus(e);
    const msg = status === 500 ? 'Server error' : (e as Error)?.message || 'Error';
    if (status === 500) console.error('[v1/checkout/sessions]', e);
    return NextResponse.json({ error: msg }, { status, headers });
  }
}
