import { readFileSync } from 'node:fs';
import { containPath, resolveRepoRoot } from './paths.ts';
import { fetchVerifiedRemote, type RemoteOptions } from './remote.ts';
import { PolarisSyncError } from './errors.ts';
import { SCHEMA_VERSION_RE, SHA256_HEX_RE } from './validate.ts';

export type SchemaPin = {
  schema_version: string;
  openapi_sha256: string;
};

export type CheckResult = {
  status: 'unchanged' | 'drifted';
  pinned: SchemaPin | null;
  live: SchemaPin;
  reasons: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function readSchemaPin(repoRoot: string): SchemaPin | null {
  const root = resolveRepoRoot(repoRoot);
  const pinPath = containPath(root, '.polaris-schema.json', 'Schema pin');
  try {
    const parsed = JSON.parse(readFileSync(pinPath, 'utf8')) as unknown;
    if (!isRecord(parsed)) throw new PolarisSyncError('.polaris-schema.json must be a JSON object.');
    if (typeof parsed.schema_version !== 'string' || !SCHEMA_VERSION_RE.test(parsed.schema_version)) {
      throw new PolarisSyncError('.polaris-schema.json schema_version is malformed.');
    }
    if (typeof parsed.openapi_sha256 !== 'string' || !SHA256_HEX_RE.test(parsed.openapi_sha256)) {
      throw new PolarisSyncError('.polaris-schema.json openapi_sha256 is malformed.');
    }
    return { schema_version: parsed.schema_version, openapi_sha256: parsed.openapi_sha256 };
  } catch (error) {
    if (error instanceof PolarisSyncError) throw error;
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new PolarisSyncError('.polaris-schema.json could not be read.');
  }
}

export async function runCheck(args: RemoteOptions & { repoRoot: string }): Promise<CheckResult> {
  const remote = await fetchVerifiedRemote(args);
  const live = {
    schema_version: remote.changelog.schema_version,
    openapi_sha256: remote.openapiSha256,
  };
  const pinned = readSchemaPin(args.repoRoot);
  const reasons: string[] = [];
  if (!pinned) reasons.push('No .polaris-schema.json pin is present.');
  else {
    if (pinned.schema_version !== live.schema_version) {
      reasons.push(`schema_version changed from ${pinned.schema_version} to ${live.schema_version}.`);
    }
    if (pinned.openapi_sha256 !== live.openapi_sha256) {
      reasons.push('openapi_sha256 changed.');
    }
  }
  return {
    status: reasons.length === 0 ? 'unchanged' : 'drifted',
    pinned,
    live,
    reasons,
  };
}

export function formatCheckSummary(result: CheckResult): string {
  if (result.status === 'unchanged') {
    return `Polaris schema unchanged (${result.live.schema_version}, ${result.live.openapi_sha256}).`;
  }
  return ['Polaris schema drift detected.', ...result.reasons.map((reason) => `- ${reason}`)].join('\n');
}
