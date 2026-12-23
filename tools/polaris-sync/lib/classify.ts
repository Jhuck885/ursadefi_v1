import { readSchemaPin } from './check.ts';
import { PolarisSyncError } from './errors.ts';
import { decodeJson, defaultPoster, type FetchedResource } from './fetch.ts';
import { fetchVerifiedRemote, type RemoteOptions } from './remote.ts';
import { sanitizeRemoteText } from './sanitize.ts';
import { assertSafeBaseUrl, DEFAULT_BASE_URL, joinUrl } from './url.ts';
import { SHA256_HEX_RE } from './validate.ts';

export type DriftClass = 'none' | 'additive' | 'breaking';

export type ClassifyResult = {
  drift: DriftClass;
  pinned: { schema_version: string; openapi_sha256: string | null };
  live: { schema_version: string; openapi_sha256: string };
  releases: Array<{ version: string; breaking: boolean; summary: string }>;
  directives: Array<Record<string, unknown>>;
  reasons: string[];
};

export type Poster = (url: string, body: string) => Promise<FetchedResource>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function classifyRequestBody(pin: { schema_version: string; openapi_sha256: string }): string {
  return JSON.stringify({
    schema_version: pin.schema_version,
    openapi_sha256: pin.openapi_sha256,
  });
}

export async function runClassify(
  args: RemoteOptions & { repoRoot: string; poster?: Poster },
): Promise<ClassifyResult> {
  const remote = await fetchVerifiedRemote(args);
  const pin = readSchemaPin(args.repoRoot);
  if (!pin) throw new PolarisSyncError('No .polaris-schema.json pin is present.');

  const base = assertSafeBaseUrl(args.baseUrl ?? DEFAULT_BASE_URL, { allowTestInsecure: args.allowTestInsecure });
  const poster = args.poster ?? defaultPoster;
  const body = classifyRequestBody(pin);
  if (body.includes('"uses"')) {
    throw new PolarisSyncError('Classification requests must not include uses.');
  }
  const response = await poster(joinUrl(base, '/api/v1/polaris/sync/check'), body);
  if (response.status !== 200) {
    throw new PolarisSyncError(`Sync check failed with HTTP ${response.status}.`);
  }

  const headerHash = response.headers.get('x-polaris-openapi-hash')?.trim().toLowerCase() ?? '';
  const headerVersion = response.headers.get('x-polaris-schema-version')?.trim() ?? '';
  const driftHeader = response.headers.get('x-polaris-drift')?.trim() ?? '';
  if (!SHA256_HEX_RE.test(headerHash) || headerHash !== remote.openapiSha256) {
    throw new PolarisSyncError('Sync check OpenAPI hash does not match the verified live hash.');
  }
  if (headerVersion !== remote.changelog.schema_version) {
    throw new PolarisSyncError('Sync check schema version does not match the verified live changelog.');
  }

  const parsed = decodeJson(response.bytes, 'Sync check');
  if (!isRecord(parsed) || (parsed.drift !== 'none' && parsed.drift !== 'additive' && parsed.drift !== 'breaking')) {
    throw new PolarisSyncError('Sync check response is malformed.');
  }
  if (driftHeader && driftHeader !== parsed.drift) {
    throw new PolarisSyncError('X-Polaris-Drift header does not match the sync check body.');
  }
  const live = isRecord(parsed.live) ? parsed.live : null;
  if (!live || live.schema_version !== remote.changelog.schema_version || live.openapi_sha256 !== remote.openapiSha256) {
    throw new PolarisSyncError('Sync check live contract does not match the verified remote.');
  }

  const releases = Array.isArray(parsed.releases)
    ? parsed.releases.slice(0, 50).flatMap((release) => {
        if (!isRecord(release) || typeof release.version !== 'string' || typeof release.summary !== 'string') return [];
        return [
          {
            version: sanitizeRemoteText(release.version, 40),
            breaking: release.breaking === true,
            summary: sanitizeRemoteText(release.summary, 500),
          },
        ];
      })
    : [];

  return {
    drift: parsed.drift,
    pinned: { schema_version: pin.schema_version, openapi_sha256: pin.openapi_sha256 },
    live: { schema_version: remote.changelog.schema_version, openapi_sha256: remote.openapiSha256 },
    releases,
    directives: Array.isArray(parsed.directives) ? parsed.directives.slice(0, 50) : [],
    reasons: Array.isArray(parsed.reasons)
      ? parsed.reasons.filter((reason): reason is string => typeof reason === 'string').slice(0, 50).map((reason) => sanitizeRemoteText(reason))
      : [],
  };
}

export function classifyExitCode(drift: DriftClass): number {
  switch (drift) {
    case 'none':
      return 0;
    case 'additive':
      return 2;
    case 'breaking':
      return 3;
    default: {
      const neverDrift: never = drift;
      return neverDrift;
    }
  }
}
