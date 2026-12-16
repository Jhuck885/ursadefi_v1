import { NextResponse } from 'next/server';
import { errorStatus } from '@/lib/dal/core';
import { authenticateAppBearer } from '@/lib/saas/apps';
import { getCheckoutSessionForApp } from '@/lib/saas/checkout';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

type Ctx = { params: Promise<{ id: string }> };

/** Server-to-server lookup of a Checkout Session status owned by the authenticated SaaS app. */
export async function GET(request: Request, ctx: Ctx) {
  try {
    const app = await authenticateAppBearer(request);
    const { id } = await ctx.params;
    const session = await getCheckoutSessionForApp(app, id);
    return NextResponse.json(session, { headers });
  } catch (e) {
    const status = errorStatus(e);
    const msg = status === 500 ? 'Server error' : (e as Error)?.message || 'Error';
    if (status === 500) console.error('[v1/checkout/sessions/id]', e);
    return NextResponse.json({ error: msg }, { status, headers });
  }
}
