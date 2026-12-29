import { polarisResponseHeaders } from '@/lib/polaris/http';

export const runtime = 'nodejs';
export const dynamic = 'force-static';

const GLAMA_CLAIM_PAYLOAD = {
  $schema: 'https://glama.ai/mcp/schemas/connector.json',
  claim: 'glama_claim_jsrZ5zdishjZ2IFzHwG_0fnQqMtdErCJ',
} as const;

export async function GET() {
  return new Response(`${JSON.stringify(GLAMA_CLAIM_PAYLOAD, null, 2)}\n`, {
    status: 200,
    headers: polarisResponseHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    }),
  });
}
