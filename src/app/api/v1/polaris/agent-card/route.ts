import { POLARIS_AGENT_CARD } from '@/lib/polaris/agent-card';
import { polarisResponseHeaders } from '@/lib/polaris/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return new Response(JSON.stringify(POLARIS_AGENT_CARD), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      ...polarisResponseHeaders(),
    },
  });
}
