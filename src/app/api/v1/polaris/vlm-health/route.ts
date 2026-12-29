import { clientIp } from '@/lib/auth-store';
import { consumeVlmHealthProbeLimit } from '@/lib/polaris/durable-limits';
import { polarisJson } from '@/lib/polaris/http';
import {
  fetchPolarisVlmHealth,
  POLARIS_GATEWAY_VLM_MODEL,
  POLARIS_VLM_DEFAULT_MODEL,
} from '@/lib/polaris/vlm-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const PROBE_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedProbe: { at: number; body: Awaited<ReturnType<typeof fetchPolarisVlmHealth>> } | null = null;

export async function GET(request?: Request) {
  const probeRequested = request ? new URL(request.url).searchParams.get('probe') === '1' : false;
  const baseUrl = process.env.POLARIS_VLM_GUARD_URL?.trim().replace(/\/+$/, '');

  // Never wake Modal GPU containers on passive page loads or unauthenticated health scrapes.
  if (!probeRequested || !baseUrl) {
    return polarisJson(
      {
        configured: Boolean(baseUrl),
        healthy: true,
        model_id: POLARIS_VLM_DEFAULT_MODEL,
        license: 'Apache-2.0',
        mode: baseUrl ? 'live_vlm_service' : 'sandbox_evaluator',
        gateway_vision_model: POLARIS_GATEWAY_VLM_MODEL,
        detail: baseUrl
          ? 'Polaris-VLM (Google Gemma 4 Apache 2.0) configured with scale-to-zero GPU; wakes on demand for live image scans.'
          : `Live Vision AI (${POLARIS_GATEWAY_VLM_MODEL} via Vercel AI Gateway) inspects uploaded screenshots; custom Gemma 4 weights activate when POLARIS_VLM_GUARD_URL is configured.`,
      },
      200,
      { 'Cache-Control': 'public, max-age=60' },
    );
  }

  const now = Date.now();
  if (cachedProbe && now - cachedProbe.at < PROBE_CACHE_TTL_MS) {
    return polarisJson(cachedProbe.body, 200, { 'Cache-Control': 'public, max-age=60' });
  }

  const limit = await consumeVlmHealthProbeLimit(request ? clientIp(request) : 'unknown');
  if (!limit.ok) {
    return polarisJson(
      { error: 'rate_limited', message: 'Too many live VLM health probes. Try again later.' },
      limit.unavailable ? 503 : 429,
      { 'Retry-After': String(limit.retryAfterSec) },
    );
  }

  const health = await fetchPolarisVlmHealth();
  cachedProbe = { at: Date.now(), body: health };
  return polarisJson(health, 200, { 'Cache-Control': 'public, max-age=60' });
}
