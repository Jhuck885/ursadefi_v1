import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site-copy';

// Public, indexable pages only. /pay is never listed (noindex + disallowed).
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/faq`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE_URL}/help`, changeFrequency: 'monthly', priority: 0.5 },
  ];
}
