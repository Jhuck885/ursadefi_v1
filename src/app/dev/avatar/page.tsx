import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import AvatarPreview from './AvatarPreview';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Preview-only render of the wallet box and avatar picker for screenshots. 404 in production. */
export default function DevAvatarPage() {
  if (process.env.VERCEL_ENV === 'production' || (process.env.NODE_ENV === 'production' && !process.env.VERCEL_ENV)) notFound();
  return <AvatarPreview />;
}
