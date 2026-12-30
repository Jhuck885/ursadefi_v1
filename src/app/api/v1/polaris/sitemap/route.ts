import { POLARIS_WHITEPAPER_DATE } from '@/lib/polaris/whitepaper';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BASE = 'https://polarisone.xyz';

export type PolarisSitemapEntry = {
  url: string;
  lastmod: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  priority: string;
};

export const POLARIS_SITEMAP_ENTRIES: readonly PolarisSitemapEntry[] = [
  { url: `${BASE}/`, lastmod: POLARIS_WHITEPAPER_DATE, changefreq: 'weekly', priority: '1.0' },
  { url: `${BASE}/whitepaper`, lastmod: POLARIS_WHITEPAPER_DATE, changefreq: 'weekly', priority: '0.9' },
  { url: `${BASE}/verify`, lastmod: POLARIS_WHITEPAPER_DATE, changefreq: 'weekly', priority: '0.9' },
  { url: `${BASE}/compare`, lastmod: POLARIS_WHITEPAPER_DATE, changefreq: 'weekly', priority: '0.9' },
  { url: `${BASE}/trust`, lastmod: POLARIS_WHITEPAPER_DATE, changefreq: 'weekly', priority: '0.9' },
  { url: `${BASE}/whitepaper.pdf`, lastmod: POLARIS_WHITEPAPER_DATE, changefreq: 'monthly', priority: '0.85' },
  { url: `${BASE}/sample-catch-report.pdf`, lastmod: POLARIS_WHITEPAPER_DATE, changefreq: 'monthly', priority: '0.8' },
  { url: `${BASE}/security-pack.pdf`, lastmod: POLARIS_WHITEPAPER_DATE, changefreq: 'monthly', priority: '0.8' },
  { url: `${BASE}/llms.txt`, lastmod: POLARIS_WHITEPAPER_DATE, changefreq: 'weekly', priority: '0.7' },
  { url: `${BASE}/llms-full.txt`, lastmod: POLARIS_WHITEPAPER_DATE, changefreq: 'weekly', priority: '0.7' },
];

export function buildPolarisSitemapXml(): string {
  const items = POLARIS_SITEMAP_ENTRIES.map(
    (e) =>
      `  <url>\n    <loc>${e.url}</loc>\n    <lastmod>${e.lastmod}</lastmod>\n    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority}</priority>\n  </url>`,
  ).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</urlset>\n`;
}

export async function GET() {
  return new Response(buildPolarisSitemapXml(), {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
