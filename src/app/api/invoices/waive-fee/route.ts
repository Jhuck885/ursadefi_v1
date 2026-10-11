import { NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/session';
import { errorStatus, requireWallet } from '@/lib/dal/core';
import { getOwnedInvoice, waiveFee } from '@/lib/dal/invoices';
import { isAdminWallet } from '@/lib/admin';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

/**
 * POST { invoiceId }: admin-only fee waiver. Same-origin, signed-in session, session wallet in
 * ADMIN_WALLETS (unset -> 403), invoice owned by that wallet. Records fee_paid_at + fee_waived_at/by
 * and moves to settled (minted stays minted). Already paid -> 409.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
  } catch (e) {
    return NextResponse.json({ error: 'Forbidden' }, { status: errorStatus(e), headers });
  }
  try {
    const wallet = await requireWallet();
    if (!isAdminWallet(wallet)) {
      console.warn('waive-fee refused', 403);
      return NextResponse.json({ error: 'Only an admin can waive the fee' }, { status: 403, headers });
    }
    const body = await request.json().catch(() => ({}));
    const owned = await getOwnedInvoice(body?.invoiceId);
    await waiveFee(owned.wallet, owned.row);
    return NextResponse.json({ ok: true, status: String(owned.row.status).toLowerCase() === 'minted' ? 'minted' : 'settled', waived: true }, { headers });
  } catch (e) {
    const status = errorStatus(e);
    if (status >= 500 && status !== 503) {
      console.error('waive-fee error', (e as Error)?.message);
      return NextResponse.json({ error: 'Temporarily unavailable' }, { status: 503, headers });
    }
    return NextResponse.json({ error: (e as Error)?.message || 'Error' }, { status, headers });
  }
}
