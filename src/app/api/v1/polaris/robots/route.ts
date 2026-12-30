export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POLARIS_AI_AND_SEARCH_CRAWLERS = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'GPTBot',
  'PerplexityBot',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'Claude-Web',
  'anthropic-ai',
  'Google-Extended',
  'Googlebot',
  'Bingbot',
  'Applebot-Extended',
  'BraveBot',
  'xAI-Bot',
  'GrokBot',
  'Amazonbot',
] as const;

export function buildPolarisRobotsTxt(): string {
  const lines: string[] = [
    '# PolarisOne (https://polarisone.xyz) — AI Search & Web Crawler Policy',
    '# LLMs Index: https://polarisone.xyz/llms.txt',
    '# LLMs Full Corpus: https://polarisone.xyz/llms-full.txt',
    '',
  ];

  for (const ua of [...POLARIS_AI_AND_SEARCH_CRAWLERS, '*']) {
    lines.push(`User-agent: ${ua}`);
    lines.push('Allow: /');
    lines.push('Disallow: /pay/');
    lines.push('Disallow: /api/');
    lines.push('');
  }

  lines.push('Sitemap: https://polarisone.xyz/sitemap.xml');
  lines.push('');
  return lines.join('\n');
}

export async function GET() {
  return new Response(buildPolarisRobotsTxt(), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
