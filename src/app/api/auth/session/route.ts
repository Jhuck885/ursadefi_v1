import { NextResponse } from 'next/server';
import { readSession } from '@/lib/session';
import { isAdminWallet } from '@/lib/admin';

export const dynamic = 'force-dynamic';

/** Returns the server-verified wallet for this browser's session (or null), and whether it is an admin (ADMIN_WALLETS). */
export async function GET() {
  let wallet: string | null = null;
  try {
    wallet = (await readSession())?.wallet ?? null;
  } catch {
    wallet = null;
  }
  return NextResponse.json({ wallet, isAdmin: isAdminWallet(wallet) }, { headers: { 'Cache-Control': 'no-store' } });
}
