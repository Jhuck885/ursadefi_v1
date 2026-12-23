import { NextResponse, type NextRequest } from 'next/server';

const POLARIS_HOSTS = new Set(['polarisone.xyz', 'www.polarisone.xyz']);

export function proxy(request: NextRequest) {
  const host = (request.headers.get('host') ?? '').split(':')[0]?.toLowerCase() ?? '';
  const isPolarisHost = POLARIS_HOSTS.has(host);
  const path = request.nextUrl.pathname;
  const requestHeaders = new Headers(request.headers);

  if (path === '/products/polaris-one' || path === '/products/polaris-one/whitepaper' || (isPolarisHost && (path === '/' || path === '/whitepaper' || path === '/blog'))) {
    requestHeaders.set('x-polaris-page', '1');
  }

  if (isPolarisHost && path === '/') {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = '/products/polaris-one';
    return NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } });
  }

  if (isPolarisHost && (path === '/whitepaper' || path === '/blog')) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = '/products/polaris-one/whitepaper';
    return NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } });
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ['/', '/whitepaper', '/blog', '/products/polaris-one', '/products/polaris-one/whitepaper'],
};
