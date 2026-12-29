import { polarisResponseHeaders } from '@/lib/polaris/http';

export const runtime = 'nodejs';
export const dynamic = 'force-static';

const MCP_REGISTRY_AUTH_RECORD = 'v=MCPv1; k=ed25519; p=CSdPIMzAVKR+yhSlXRhAQRkjedChYAFq8YztYTkgJgw=\n';

export async function GET() {
  return new Response(MCP_REGISTRY_AUTH_RECORD, {
    status: 200,
    headers: polarisResponseHeaders({
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    }),
  });
}
