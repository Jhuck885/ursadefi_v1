import { NextResponse, type NextRequest } from 'next/server';

const POLARIS_HOSTS = new Set(['polarisone.xyz', 'www.polarisone.xyz']);

export function proxy(request: NextRequest) {
  const host = (request.headers.get('host') ?? '').split(':')[0]?.toLowerCase() ?? '';
  const isPolarisHost = POLARIS_HOSTS.has(host);
  const requestHeaders = new Headers(request.headers);

  if (request.nextUrl.pathname === '/products/polaris-one' || (isPolarisHost && request.nextUrl.pathname === '/')) {
    requestHeaders.set('x-polaris-page', '1');
  }

  if (isPolarisHost && request.nextUrl.pathname === '/') {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = '/products/polaris-one';
    return NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } });
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ['/', '/products/polaris-one'],
};
