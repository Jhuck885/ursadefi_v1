export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POLARIS_SECURITY_TXT_EXPIRES = '2027-12-31T23:59:59.000Z';

export function buildPolarisSecurityTxt(): string {
  return [
    '# PolarisOne (https://polarisone.xyz) — Responsible Vulnerability Disclosure (RFC 9116)',
    '# Scope: API routes, Ed25519 receipt verification, policy enforcement, tenant isolation,',
    '# webhook SSRF controls, MCP endpoint, and VLM prompt-injection / parser bypasses.',
    'Contact: https://github.com/Jhuck885/ursadefi_v1/security/advisories/new',
    'Contact: mailto:pilots@polarisone.xyz',
    `Expires: ${POLARIS_SECURITY_TXT_EXPIRES}`,
    'Preferred-Languages: en',
    'Canonical: https://polarisone.xyz/.well-known/security.txt',
    'Policy: https://polarisone.xyz/trust',
    '',
  ].join('\n');
}

export async function GET() {
  return new Response(buildPolarisSecurityTxt(), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
