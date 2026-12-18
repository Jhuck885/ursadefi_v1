import type { Metadata } from 'next';
import SentimentDashboard from '@/components/sentiment/SentimentDashboard';
import { querySentimentDashboard } from '@/lib/sentiment/store';
import { SITE_URL } from '@/lib/site-copy';

export const dynamic = 'force-dynamic';

const TITLE = 'UrsaDeFi Real-Time Bitcoin Sentiment & Fear and Greed Index';
const DESCRIPTION =
  'Experimental four-pillar Bitcoin sentiment index combining X posts + Google Trends, US spot ETF flows, derivatives funding & constant-90d basis, and Polymarket international touch odds.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/btc-sentiment' },
  openGraph: {
    type: 'website',
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/btc-sentiment`,
  },
  twitter: {
    card: 'summary',
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default async function BtcSentimentPage() {
  const initialData = await querySentimentDashboard('7d');
  return <SentimentDashboard initialData={initialData} />;
}
