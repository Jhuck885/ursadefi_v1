import { clientIp } from '@/lib/auth-store';
import { consumeSyncCheckLimit } from '@/lib/polaris/durable-limits';
import { polarisJson } from '@/lib/polaris/http';
import { parseJsonObject, readSyncBodyText, unknownField } from '@/lib/polaris/sync-body';
import { classifyDrift, SCHEMA_VERSION_RE, SHA256_HEX_RE, type SyncCheckInput } from '@/lib/polaris/sync-drift';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED = ['schema_version', 'openapi_sha256', 'uses'] as const;

function checkHeaders(drift: string, compatible: boolean, deprecated: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Polaris-Drift': drift,
    'X-Polaris-Compatible': compatible ? 'true' : 'false',
  };
  if (deprecated) {
    headers.Deprecation = 'true';
    headers.Sunset = 'Wed, 23 Dec 2026 00:00:00 GMT';
  }
  return headers;
}

function validateInput(body: Record<string, unknown>): { ok: true; value: SyncCheckInput } | { ok: false; response: Response } {
  const unknown = unknownField(body, ALLOWED);
  if (unknown) return { ok: false, response: polarisJson({ error: 'unknown_field', field: unknown }, 400) };
  if (typeof body.schema_version !== 'string' || !SCHEMA_VERSION_RE.test(body.schema_version)) {
    return { ok: false, response: polarisJson({ error: 'invalid_schema_version' }, 400) };
  }
  if (body.openapi_sha256 !== undefined) {
    if (typeof body.openapi_sha256 !== 'string' || !SHA256_HEX_RE.test(body.openapi_sha256)) {
      return { ok: false, response: polarisJson({ error: 'invalid_openapi_sha256' }, 400) };
    }
  }
  let uses: string[] | undefined;
  if (body.uses !== undefined) {
    if (!Array.isArray(body.uses) || body.uses.length > 50) {
      return { ok: false, response: polarisJson({ error: 'invalid_uses' }, 400) };
    }
    uses = [];
    for (const entry of body.uses) {
      if (typeof entry !== 'string' || entry.length === 0 || entry.length > 120) {
        return { ok: false, response: polarisJson({ error: 'invalid_uses' }, 400) };
      }
      uses.push(entry);
    }
  }
  return {
    ok: true,
    value: {
      schema_version: body.schema_version,
      openapi_sha256: typeof body.openapi_sha256 === 'string' ? body.openapi_sha256 : undefined,
      uses,
    },
  };
}

async function runCheck(request: Request, body: Record<string, unknown>): Promise<Response> {
  const limit = await consumeSyncCheckLimit(clientIp(request));
  if (!limit.ok) {
    if (limit.unavailable) return polarisJson({ error: 'sync_unavailable' }, 503);
    return polarisJson({ error: 'rate_limited' }, 429, { 'Retry-After': String(limit.retryAfterSec) });
  }
  const parsed = validateInput(body);
  if (!parsed.ok) return parsed.response;
  const result = classifyDrift(parsed.value);
  const { deprecatedPaths, ...payload } = result;
  return polarisJson(
    payload,
    200,
    checkHeaders(result.drift, result.drift !== 'breaking', deprecatedPaths.length > 0),
  );
}

export async function POST(request: Request): Promise<Response> {
  const raw = await readSyncBodyText(request);
  if (!raw.ok) return polarisJson({ error: 'payload_too_large' }, 413);
  const parsed = parseJsonObject(raw.text);
  if (!parsed.ok) return polarisJson({ error: 'invalid_json' }, 400);
  return runCheck(request, parsed.value);
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const body: Record<string, unknown> = {};
  const version = url.searchParams.get('schema_version');
  const hash = url.searchParams.get('openapi_sha256');
  if (version !== null) body.schema_version = version;
  if (hash !== null) body.openapi_sha256 = hash;
  return runCheck(request, body);
}
