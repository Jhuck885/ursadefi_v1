import { buildPolarisAgentCard, POLARIS_AGENT_CARD } from '@/lib/polaris/agent-card';
import { polarisResponseHeaders } from '@/lib/polaris/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const POLARIS_HOSTS = new Set(['polarisone.xyz', 'www.polarisone.xyz']);

function isPolarisHostRequest(request?: Request): boolean {
  if (!request) return false;
  const raw = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '';
  const host = (raw.split(',')[0] ?? '').split(':')[0]?.trim().toLowerCase() ?? '';
  return POLARIS_HOSTS.has(host);
}

export async function GET(request?: Request) {
  const card = isPolarisHostRequest(request)
    ? buildPolarisAgentCard('https://polarisone.xyz', true)
    : POLARIS_AGENT_CARD;

  return new Response(JSON.stringify(card), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      ...polarisResponseHeaders(),
    },
  });
}
