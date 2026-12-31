import { NextResponse, type NextRequest } from 'next/server';

const POLARIS_HOSTS = new Set(['polarisone.xyz', 'www.polarisone.xyz']);

const POLARIS_PAGE_REWRITES: Record<string, string> = {
  '/': '/products/polaris-one',
  '/whitepaper': '/products/polaris-one/whitepaper',
  '/blog': '/products/polaris-one/whitepaper',
  '/verify': '/products/polaris-one/verify',
  '/compare': '/products/polaris-one/compare',
  '/trust': '/products/polaris-one/trust',
  '/security': '/products/polaris-one/trust',
  '/privacy': '/products/polaris-one/trust',
};

const POLARIS_DISCOVERY_REWRITES: Record<string, string> = {
  '/.well-known/polaris-agent-card.json': '/api/v1/polaris/agent-card',
  '/.well-known/agent-card.json': '/api/v1/polaris/agent-card',
  '/.well-known/agent.json': '/api/v1/polaris/agent-card',
  '/.well-known/mcp-registry-auth': '/api/v1/polaris/mcp-registry-auth',
  '/.well-known/glama.json': '/api/v1/polaris/glama-claim',
  '/api/v1/polaris/mcp/.well-known/glama.json': '/api/v1/polaris/glama-claim',
  '/.well-known/security.txt': '/api/v1/polaris/security-txt',
  '/security.txt': '/api/v1/polaris/security-txt',
  '/llms.txt': '/api/v1/polaris/llms',
  '/llms-full.txt': '/api/v1/polaris/llms?full=1',
  '/robots.txt': '/api/v1/polaris/robots',
  '/sitemap.xml': '/api/v1/polaris/sitemap',
  '/favicon.ico': '/polaris-favicon.ico',
  '/apple-touch-icon.png': '/polaris-apple-touch-icon.png',
  '/whitepaper.pdf': '/whitepaper/PolarisOne-Whitepaper-Rev3.pdf',
  '/sample-catch-report.pdf': '/whitepaper/PolarisOne-Sample-Catch-Report.pdf',
  '/security-pack.pdf': '/whitepaper/PolarisOne-Security-Diligence-Pack.pdf',
};

export function proxy(request: NextRequest) {
  const rawHost = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '';
  const host = (rawHost.split(',')[0] ?? '').split(':')[0]?.trim().toLowerCase() ?? '';
  const isPolarisHost = POLARIS_HOSTS.has(host);
  const path = request.nextUrl.pathname;
  const requestHeaders = new Headers(request.headers);

  if (isPolarisHost) {
    requestHeaders.set('x-polaris-host', '1');
  }

  const isPolarisProductPath =
    path === '/products/polaris-one' ||
    path === '/products/polaris-one/whitepaper' ||
    path === '/products/polaris-one/verify' ||
    path === '/products/polaris-one/compare' ||
    path === '/products/polaris-one/trust';

  if (isPolarisProductPath || (isPolarisHost && path in POLARIS_PAGE_REWRITES)) {
    requestHeaders.set('x-polaris-page', '1');
  }

  if (isPolarisHost && path in POLARIS_PAGE_REWRITES) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = POLARIS_PAGE_REWRITES[path];
    return NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } });
  }

  if (isPolarisHost && path in POLARIS_DISCOVERY_REWRITES) {
    const target = POLARIS_DISCOVERY_REWRITES[path];
    const [targetPath, query] = target.split('?');
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = targetPath;
    if (query) {
      rewriteUrl.search = `?${query}`;
    }
    return NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } });
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: [
    '/',
    '/favicon.ico',
    '/apple-touch-icon.png',
    '/whitepaper',
    '/whitepaper.pdf',
    '/sample-catch-report.pdf',
    '/security-pack.pdf',
    '/blog',
    '/verify',
    '/compare',
    '/trust',
    '/security',
    '/privacy',
    '/llms.txt',
    '/llms-full.txt',
    '/robots.txt',
    '/sitemap.xml',
    '/.well-known/polaris-agent-card.json',
    '/.well-known/agent-card.json',
    '/.well-known/agent.json',
    '/.well-known/mcp-registry-auth',
    '/.well-known/glama.json',
    '/api/v1/polaris/mcp/.well-known/glama.json',
    '/.well-known/security.txt',
    '/security.txt',
    '/products/polaris-one',
    '/products/polaris-one/whitepaper',
    '/products/polaris-one/verify',
    '/products/polaris-one/compare',
    '/products/polaris-one/trust',
  ],
};
