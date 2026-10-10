import { NextResponse } from 'next/server';

// Retired (security work order rev2). The unverified client-trusted sign-in flow
// is being replaced by server-verified Xaman sign-in with an httpOnly session.
// TODO(security): remove this stub once the new auth routes ship.
export async function POST() {
  return NextResponse.json(
    { error: 'This sign-in endpoint is retired. New secure sign-in routes are coming soon.' },
    { status: 410 }
  );
}
