import { handlePolarisMcp } from '@/lib/polaris/mcp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function mcpResponse(body: unknown | null, status: number): Response {
  if (body === null) {
    return new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
  }
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const outcome = await handlePolarisMcp(request);
  return mcpResponse(outcome.body, outcome.status);
}

export async function GET() {
  return mcpResponse({ error: 'method_not_allowed', message: 'POST JSON-RPC 2.0 to this endpoint.' }, 405);
}
