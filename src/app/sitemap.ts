import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site-copy';
import { POSTS } from '@/lib/blog/posts';
import { WHITEPAPER } from '@/lib/whitepaper';

// Public, indexable pages only. /pay is never listed (noindex + disallowed).
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/faq`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE_URL}/help`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/blog`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${SITE_URL}/whitepaper`, lastModified: WHITEPAPER.published, changeFrequency: 'monthly', priority: 0.6 },
    ...POSTS.map((p) => ({
      url: `${SITE_URL}/blog/${p.slug}`,
      lastModified: p.date,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
  ];
}
