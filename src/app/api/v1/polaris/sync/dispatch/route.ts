import { verifyCronBearer, safeSecretEqual } from '@/lib/sentiment/auth';
import { POLARIS_SCHEMA_VERSION } from '@/lib/polaris/changelog';
import { polarisJson } from '@/lib/polaris/http';
import { polarisOpenApiSha256 } from '@/lib/polaris/openapi-hash';
import { parseJsonObject, readSyncBodyText, unknownField } from '@/lib/polaris/sync-body';
import { enqueueSchemaChangedDeliveries, processDueDeliveries } from '@/lib/polaris/sync-deliver';
import { classifyDrift } from '@/lib/polaris/sync-drift';
import { isSyncEncConfigured } from '@/lib/polaris/sync-sign';
import {
  clearExpiredPreviousSecrets,
  latestRelease,
  markReleaseBreaking,
  probeSyncStore,
  recordRelease,
  SyncStoreUnavailable,
} from '@/lib/polaris/sync-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function bearerToken(request: Request): string {
  const header = request.headers.get('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

function verifyDispatchBearer(request: Request): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const secret = process.env.POLARIS_SYNC_DISPATCH_SECRET?.trim();
  if (!secret) return { ok: false, status: 503, error: 'sync_not_configured' };
  if (!safeSecretEqual(bearerToken(request), secret)) return { ok: false, status: 401, error: 'unauthorized' };
  return { ok: true };
}

async function readEmptyBody(request: Request): Promise<Response | null> {
  const raw = await readSyncBodyText(request);
  if (!raw.ok) return polarisJson({ error: 'payload_too_large' }, 413);
  const parsed = parseJsonObject(raw.text);
  if (!parsed.ok) return polarisJson({ error: 'invalid_json' }, 400);
  const unknown = unknownField(parsed.value, []);
  if (unknown) return polarisJson({ error: 'unknown_field', field: unknown }, 400);
  return null;
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = Date.now();
  const auth = verifyDispatchBearer(request);
  if (!auth.ok) return polarisJson({ error: auth.error }, auth.status);
  if (!isSyncEncConfigured()) return polarisJson({ error: 'sync_not_configured' }, 503);

  const bodyError = await readEmptyBody(request);
  if (bodyError) return bodyError;

  try {
    await probeSyncStore();
    await clearExpiredPreviousSecrets();
    const liveVersion = POLARIS_SCHEMA_VERSION;
    const liveHash = polarisOpenApiSha256();
    const recorded = await recordRelease(liveVersion, liveHash);
    if (recorded.result === 'recorded') {
      const previous =
        recorded.release && typeof recorded.release.previous_schema_version === 'string'
          ? recorded.release.previous_schema_version
          : null;
      if (previous) {
        const classified = classifyDrift({ schema_version: previous });
        const sameVersionHashChange =
          recorded.release &&
          recorded.release.schema_version === previous &&
          recorded.release.breaking === true;
        if (classified.drift === 'breaking' || sameVersionHashChange) {
          await markReleaseBreaking(liveVersion, liveHash, true);
        }
      }
    }
    const latest = await latestRelease();
    const enqueued = await enqueueSchemaChangedDeliveries(latest?.previous_schema_version ?? null);
    const processed = await processDueDeliveries(startedAt);
    return polarisJson({
      release: recorded.result,
      enqueued,
      attempted: processed.attempted,
      delivered: processed.delivered,
      retrying: processed.retrying,
      failed: processed.failed,
    });
  } catch (error) {
    if (error instanceof SyncStoreUnavailable) return polarisJson({ error: 'sync_unavailable' }, 503);
    return polarisJson({ error: 'sync_unavailable' }, 503);
  }
}

export async function GET(request: Request): Promise<Response> {
  const startedAt = Date.now();
  const auth = verifyCronBearer(request);
  if (!auth.ok) {
    const error = auth.status === 503 ? 'sync_not_configured' : 'unauthorized';
    return polarisJson({ error }, auth.status);
  }
  if (!isSyncEncConfigured()) return polarisJson({ error: 'sync_not_configured' }, 503);

  try {
    await probeSyncStore();
    await clearExpiredPreviousSecrets();
    const processed = await processDueDeliveries(startedAt);
    return polarisJson({
      attempted: processed.attempted,
      delivered: processed.delivered,
      retrying: processed.retrying,
      failed: processed.failed,
    });
  } catch (error) {
    if (error instanceof SyncStoreUnavailable) return polarisJson({ error: 'sync_unavailable' }, 503);
    return polarisJson({ error: 'sync_unavailable' }, 503);
  }
}
