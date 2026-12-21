import { defaultFetcher, decodeJson, type PolarisFetcher } from './fetch.ts';
import { PolarisSyncError } from './errors.ts';
import { assertSafeBaseUrl, DEFAULT_BASE_URL, joinUrl } from './url.ts';
import {
  assertHashAgreement,
  headerValue,
  parseChangelog,
  parseOpenApi,
  sha256Hex,
  type ChangelogDocument,
  type OpenApiDocument,
} from './validate.ts';

export type VerifiedRemote = {
  baseUrl: string;
  changelog: ChangelogDocument;
  openapi: OpenApiDocument;
  openapiRaw: unknown;
  openapiBytes: Uint8Array;
  openapiSha256: string;
  schemaVersionHeader: string;
  openapiHashHeader: string;
};

export type RemoteOptions = {
  baseUrl?: string;
  fetcher?: PolarisFetcher;
  allowTestInsecure?: boolean;
};

export async function fetchVerifiedRemote(options: RemoteOptions = {}): Promise<VerifiedRemote> {
  const base = assertSafeBaseUrl(options.baseUrl ?? DEFAULT_BASE_URL, {
    allowTestInsecure: options.allowTestInsecure,
  });
  const fetcher = options.fetcher ?? defaultFetcher;
  const changelogUrl = joinUrl(base, '/api/v1/polaris/changelog');
  const openapiUrl = joinUrl(base, '/polaris-openapi.json');

  const changelogResponse = await fetcher(changelogUrl);
  if (changelogResponse.status !== 200) {
    throw new PolarisSyncError(`Changelog request failed with HTTP ${changelogResponse.status}.`);
  }
  const openapiResponse = await fetcher(openapiUrl);
  if (openapiResponse.status !== 200) {
    throw new PolarisSyncError(`OpenAPI request failed with HTTP ${openapiResponse.status}.`);
  }

  const changelog = parseChangelog(decodeJson(changelogResponse.bytes, 'Changelog'));
  const openapiRaw = decodeJson(openapiResponse.bytes, 'OpenAPI spec');
  const openapi = parseOpenApi(openapiRaw);
  const openapiSha256 = sha256Hex(openapiResponse.bytes);
  const headerHash = headerValue(changelogResponse.headers, 'x-polaris-openapi-hash');
  assertHashAgreement({
    fetchedOpenApiSha256: openapiSha256,
    headerHash,
    bodyHash: changelog.openapi_sha256,
  });

  const schemaVersionHeader = changelogResponse.headers.get('x-polaris-schema-version');
  if (!schemaVersionHeader || !schemaVersionHeader.trim()) {
    throw new PolarisSyncError('Changelog response is missing the X-Polaris-Schema-Version header.');
  }
  if (schemaVersionHeader.trim() !== changelog.schema_version) {
    throw new PolarisSyncError('X-Polaris-Schema-Version header does not match changelog.schema_version.');
  }

  return {
    baseUrl: base.toString().replace(/\/$/, ''),
    changelog,
    openapi,
    openapiRaw,
    openapiBytes: openapiResponse.bytes,
    openapiSha256,
    schemaVersionHeader: schemaVersionHeader.trim(),
    openapiHashHeader: headerHash!,
  };
}
