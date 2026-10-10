import { NextResponse } from 'next/server';
import { readSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** Returns the server-verified wallet for this browser's session, or null. */
export async function GET() {
  let wallet: string | null = null;
  try {
    wallet = (await readSession())?.wallet ?? null;
  } catch {
    wallet = null;
  }
  return NextResponse.json({ wallet }, { headers: { 'Cache-Control': 'no-store' } });
}
