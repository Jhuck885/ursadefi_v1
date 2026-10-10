import 'server-only';
import { NextResponse } from 'next/server';
import { assertSameOrigin } from '../session';
import { errorStatus } from './core';

/** Wrap a DAL route: mutations require same-origin; errors map to status without leaking internals. */
export async function dalRoute(request: Request, mutation: boolean, fn: () => Promise<unknown>) {
  try {
    if (mutation) assertSameOrigin(request);
    const data = await fn();
    return NextResponse.json({ data: data ?? null }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    const status = errorStatus(e);
    const msg = status === 500 ? 'Server error' : (e as Error)?.message || 'Error';
    if (status === 500) console.error('[dal]', e);
    const code = (e as { code?: unknown })?.code;
    return NextResponse.json(typeof code === 'string' && status !== 500 ? { error: msg, code } : { error: msg }, { status });
  }
}

export async function jsonBody(request: Request): Promise<Record<string, any>> {
  try {
    const b = await request.json();
    return b && typeof b === 'object' ? b : {};
  } catch {
    return {};
  }
}
