import type { Metadata } from 'next';
import PayPageClient from './PayPageClient';

// Public payer page. noindex; no referrer; OG/share metadata never carries the token
// (the token lives only in the URL fragment, which servers, logs and crawlers never see).
export const metadata: Metadata = {
  title: 'Pay invoice | UrsaDeFi',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: 'no-referrer',
  openGraph: { title: 'Pay invoice | UrsaDeFi', url: 'https://www.ursadefi.com/', siteName: 'UrsaDeFi' },
};

export default async function PayPage({ params }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = await params;
  return <PayPageClient invoiceId={decodeURIComponent(invoiceId).slice(0, 128)} />;
}
