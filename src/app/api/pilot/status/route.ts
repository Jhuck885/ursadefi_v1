import { NextResponse } from 'next/server';
import { readSession } from '@/lib/session';
import { isAdminWallet } from '@/lib/admin';
import { readPilotStatus } from '@/lib/pilot';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

/**
 * GET pilot kill-switch + allowlist for Settings → Pilot.
 * Admin (ADMIN_WALLETS) only. Non-admin / signed-out → 403 (page stays hidden).
 * Values come from env (X402_ENABLED / X402_PILOT_WALLETS); no DB writes.
 */
export async function GET() {
  let wallet: string | null = null;
  try {
    wallet = (await readSession())?.wallet ?? null;
  } catch {
    wallet = null;
  }
  if (!isAdminWallet(wallet)) {
    return NextResponse.json({ error: 'Owner only' }, { status: 403, headers });
  }
  const status = readPilotStatus();
  return NextResponse.json(
    {
      enabled: status.enabled,
      allowlist: status.allowlist,
      source: 'env',
      vars: { enabled: 'X402_ENABLED', allowlist: 'X402_PILOT_WALLETS' },
      note: 'Kill switch defaults off. Flip via deployment env — no database.',
    },
    { headers },
  );
}
