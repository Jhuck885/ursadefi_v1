import { NextResponse } from 'next/server';
import { dalRoute, jsonBody } from '@/lib/dal/route';
import { assertSameOrigin } from '@/lib/session';
import { createMyAccount } from '@/lib/dal/profile';
import { logRefusal } from '@/lib/dal/refusal-log';
import { validateSignup } from '@/lib/signup';

export const dynamic = 'force-dynamic';

/**
 * POST /api/signup
 *   { validateOnly: true, ...fields }  step 1: check the fields, store nothing (no session needed).
 *   { ...fields }                      step 2: after Xaman sign-in, create the account for the session wallet.
 * 422 { error, fields } on invalid input. Never logs the body.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
  } catch {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const body = await jsonBody(request);
  const checked = validateSignup(body);
  if (!checked.ok) {
    logRefusal('SIGNUP', 422); // status code only
    return NextResponse.json({ error: 'Check the highlighted fields.', fields: checked.errors }, { status: 422, headers: { 'Cache-Control': 'no-store' } });
  }
  if (body.validateOnly === true) {
    return NextResponse.json({ data: { valid: true } }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const res = await dalRoute(request, true, () => createMyAccount(checked.value));
  logRefusal('SIGNUP', res.status);
  return res;
}
