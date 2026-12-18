import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site-copy';
import { POSTS } from '@/lib/blog/posts';
import { PAPER_DATE, PAPER_PATH } from '@/lib/whitepaper/bitcoin-treasury';
import {
  PAPER_DATE as AGENTIC_DATE,
  PAPER_PATH as AGENTIC_PATH,
} from '@/lib/whitepaper/agentic-transactions';
import {
  PAPER_DATE as SENTIMENT_DATE,
  PAPER_PATH as SENTIMENT_PATH,
} from '@/lib/whitepaper/btc-sentiment-index';

// Public, indexable pages only. /pay is never listed (noindex + disallowed).
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/products`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE_URL}/products/polaris-one`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE_URL}/faq`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE_URL}/help`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/blog`, changeFrequency: 'weekly', priority: 0.7 },
    ...POSTS.map((p) => ({
      url: `${SITE_URL}/blog/${p.slug}`,
      lastModified: p.date,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
    {
      url: `${SITE_URL}/btc-sentiment`,
      lastModified: SENTIMENT_DATE,
      changeFrequency: 'hourly',
      priority: 0.7,
    },
    {
      url: `${SITE_URL}${SENTIMENT_PATH}`,
      lastModified: SENTIMENT_DATE,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${SITE_URL}${AGENTIC_PATH}`,
      lastModified: AGENTIC_DATE,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${SITE_URL}${PAPER_PATH}`,
      lastModified: PAPER_DATE,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
  ];
}
