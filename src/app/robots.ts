import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site-copy';

/**
 * VERT approved allowing AI search AND training crawlers (10/10/2026). Each named group repeats
 * the disallows, because a crawler with its own group ignores the '*' group (RFC 9309).
 * User-agent tokens checked against each vendor's own docs (see PR #19 description).
 */
export const CRAWLERS = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'GPTBot',
  'PerplexityBot',
  'Google-Extended',
  'Googlebot',
  'Bingbot',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
] as const;

export const DISALLOW = ['/pay/', '/api/'];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      ...CRAWLERS.map((userAgent) => ({ userAgent, allow: '/', disallow: DISALLOW })),
      { userAgent: '*', allow: '/', disallow: DISALLOW },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
