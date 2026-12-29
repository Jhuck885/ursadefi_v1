import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clientIp } from '@/lib/auth-store';
import { consumeSyncCheckLimit } from '@/lib/polaris/durable-limits';
import { polarisJson } from '@/lib/polaris/http';
import { advisePolarisSyncDrift } from '@/lib/polaris/sync-advisor';
import { parseJsonObject, unknownField } from '@/lib/polaris/sync-body';
import { SCHEMA_VERSION_RE, SHA256_HEX_RE } from '@/lib/polaris/sync-drift';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_ADVISE_BODY_BYTES = 16_384;
const ALLOWED = ['schema_version', 'openapi_sha256', 'previous_openapi'] as const;

export async function POST(request: Request): Promise<Response> {
  const limit = await consumeSyncCheckLimit(clientIp(request));
  if (!limit.ok) {
    if (limit.unavailable) return polarisJson({ error: 'sync_unavailable' }, 503);
    return polarisJson({ error: 'rate_limited' }, 429, { 'Retry-After': String(limit.retryAfterSec) });
  }

  const text = await request.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_ADVISE_BODY_BYTES) {
    return polarisJson({ error: 'payload_too_large' }, 413);
  }
  const parsed = parseJsonObject(text);
  if (!parsed.ok) return polarisJson({ error: 'invalid_json' }, 400);
  const unknown = unknownField(parsed.value, ALLOWED);
  if (unknown) return polarisJson({ error: 'unknown_field', field: unknown }, 400);

  const schemaVersion = parsed.value.schema_version;
  if (typeof schemaVersion !== 'string' || !SCHEMA_VERSION_RE.test(schemaVersion)) {
    return polarisJson({ error: 'invalid_schema_version' }, 400);
  }

  const sha = parsed.value.openapi_sha256;
  if (sha !== undefined && (typeof sha !== 'string' || !SHA256_HEX_RE.test(sha))) {
    return polarisJson({ error: 'invalid_openapi_sha256' }, 400);
  }

  let currentOpenApi: unknown;
  if (parsed.value.previous_openapi !== undefined) {
    try {
      currentOpenApi = JSON.parse(readFileSync(join(process.cwd(), 'public', 'polaris-openapi.json'), 'utf8'));
    } catch {
      currentOpenApi = undefined;
    }
  }

  const result = await advisePolarisSyncDrift({
    schemaVersion,
    openapiSha256: typeof sha === 'string' ? sha : undefined,
    previousOpenApi: parsed.value.previous_openapi,
    currentOpenApi,
  });

  return polarisJson(result, 200, {
    'X-Polaris-Drift': result.classification.drift,
    'X-Polaris-Compatible': result.classification.drift !== 'breaking' ? 'true' : 'false',
  });
}
