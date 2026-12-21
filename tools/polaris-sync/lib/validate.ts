import { createHash } from 'node:crypto';
import { PolarisSyncError } from './errors.ts';

export const SCHEMA_VERSION_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}\.[0-9]+$/;
export const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

export type ChangelogChange = {
  path: string;
  method: string;
  kind: string;
  field: string;
  migration_hint: string;
};

export type ChangelogRelease = {
  version: string;
  released_at: string;
  breaking: boolean;
  summary: string;
  changes: ChangelogChange[];
};

export type ChangelogDocument = {
  schema_version: string;
  openapi_sha256: string;
  openapi_url: string;
  mcp_url: string;
  releases: ChangelogRelease[];
};

export type OpenApiDocument = {
  openapi: string;
  paths: Record<string, unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new PolarisSyncError(`${label} must be a non-empty string.`);
  }
  return value;
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function parseChangelog(value: unknown): ChangelogDocument {
  if (!isRecord(value)) throw new PolarisSyncError('Changelog must be a JSON object.');
  const schema_version = requireString(value.schema_version, 'changelog.schema_version');
  if (!SCHEMA_VERSION_RE.test(schema_version)) {
    throw new PolarisSyncError('changelog.schema_version is malformed.');
  }
  const openapi_sha256 = requireString(value.openapi_sha256, 'changelog.openapi_sha256');
  if (!SHA256_HEX_RE.test(openapi_sha256)) {
    throw new PolarisSyncError('changelog.openapi_sha256 must be a 64-character lowercase hex SHA-256.');
  }
  const openapi_url = requireString(value.openapi_url, 'changelog.openapi_url');
  const mcp_url = requireString(value.mcp_url, 'changelog.mcp_url');
  if (!Array.isArray(value.releases)) throw new PolarisSyncError('changelog.releases must be an array.');

  const releases = value.releases.map((release, index) => parseRelease(release, index));
  return { schema_version, openapi_sha256, openapi_url, mcp_url, releases };
}

function parseRelease(value: unknown, index: number): ChangelogRelease {
  if (!isRecord(value)) throw new PolarisSyncError(`changelog.releases[${index}] must be an object.`);
  const version = requireString(value.version, `changelog.releases[${index}].version`);
  const released_at = requireString(value.released_at, `changelog.releases[${index}].released_at`);
  if (typeof value.breaking !== 'boolean') {
    throw new PolarisSyncError(`changelog.releases[${index}].breaking must be a boolean.`);
  }
  const summary = requireString(value.summary, `changelog.releases[${index}].summary`);
  if (!Array.isArray(value.changes)) {
    throw new PolarisSyncError(`changelog.releases[${index}].changes must be an array.`);
  }
  const changes = value.changes.map((change, changeIndex) => parseChange(change, index, changeIndex));
  return { version, released_at, breaking: value.breaking, summary, changes };
}

function parseChange(value: unknown, releaseIndex: number, changeIndex: number): ChangelogChange {
  const prefix = `changelog.releases[${releaseIndex}].changes[${changeIndex}]`;
  if (!isRecord(value)) throw new PolarisSyncError(`${prefix} must be an object.`);
  return {
    path: requireString(value.path, `${prefix}.path`),
    method: requireString(value.method, `${prefix}.method`),
    kind: requireString(value.kind, `${prefix}.kind`),
    field: requireString(value.field, `${prefix}.field`),
    migration_hint: requireString(value.migration_hint, `${prefix}.migration_hint`),
  };
}

export function parseOpenApi(value: unknown): OpenApiDocument {
  if (!isRecord(value)) throw new PolarisSyncError('OpenAPI spec must be a JSON object.');
  const openapi = requireString(value.openapi, 'openapi.openapi');
  if (!openapi.startsWith('3.')) throw new PolarisSyncError('OpenAPI spec must be version 3.x.');
  if (!isRecord(value.paths)) throw new PolarisSyncError('OpenAPI spec must include a paths object.');
  return { openapi, paths: value.paths };
}

export function headerValue(headers: Headers, name: string): string | null {
  const value = headers.get(name);
  if (value === null) return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

export function assertHashAgreement(args: {
  fetchedOpenApiSha256: string;
  headerHash: string | null;
  bodyHash: string;
}): void {
  if (!args.headerHash) {
    throw new PolarisSyncError('Changelog response is missing the X-Polaris-OpenAPI-Hash header.');
  }
  if (!SHA256_HEX_RE.test(args.headerHash)) {
    throw new PolarisSyncError('X-Polaris-OpenAPI-Hash header is not a lowercase hex SHA-256.');
  }
  if (args.fetchedOpenApiSha256 !== args.headerHash || args.fetchedOpenApiSha256 !== args.bodyHash) {
    throw new PolarisSyncError(
      'OpenAPI hash mismatch: fetched polaris-openapi.json bytes, X-Polaris-OpenAPI-Hash, and changelog.openapi_sha256 must all match.',
    );
  }
}
