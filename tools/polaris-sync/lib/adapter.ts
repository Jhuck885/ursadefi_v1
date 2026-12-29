import { PolarisSyncError } from './errors.ts';
import { decodeJson, defaultPoster, type PolarisFetcher } from './fetch.ts';
import { fetchVerifiedRemote, type RemoteOptions } from './remote.ts';
import { assertSafeBaseUrl, DEFAULT_BASE_URL, joinUrl } from './url.ts';

export type AdapterPin = { schema_version: string; openapi_sha256: string };

export type AdapterOptions = RemoteOptions & {
  pin: AdapterPin;
  poster?: (url: string, body: string) => Promise<{ status: number; headers: Headers; bytes: Uint8Array }>;
  fetchImpl?: typeof fetch;
  /** Require X-Polaris-Schema-Version and X-Polaris-OpenAPI-Hash on every response (default: true). */
  requireHeaders?: boolean;
  /** Run drift check before mutating requests (POST/PUT/PATCH/DELETE) so breaking drift fails before execution (default: true). */
  preflightMutations?: boolean;
};

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function createPolarisAdapter(options: AdapterOptions) {
  let pin = { ...options.pin };
  const requireHeaders = options.requireHeaders ?? true;
  const preflightMutations = options.preflightMutations ?? true;
  const doFetch = options.fetchImpl ?? fetch;
  const poster = options.poster ?? defaultPoster;

  async function verifyDrift(): Promise<{ schema_version: string; openapi_sha256: string }> {
    const remote = await fetchVerifiedRemote({
      baseUrl: options.baseUrl,
      fetcher: options.fetcher as PolarisFetcher | undefined,
      allowTestInsecure: options.allowTestInsecure,
    });
    const base = assertSafeBaseUrl(options.baseUrl ?? DEFAULT_BASE_URL, {
      allowTestInsecure: options.allowTestInsecure,
    });
    const check = await poster(
      joinUrl(base, '/api/v1/polaris/sync/check'),
      JSON.stringify({ schema_version: pin.schema_version, openapi_sha256: pin.openapi_sha256 }),
    );
    if (check.status !== 200) {
      throw new PolarisSyncError(`Polaris One sync check failed with HTTP ${check.status}.`);
    }
    const body = decodeJson(check.bytes, 'Sync check') as {
      drift?: string;
      live?: { schema_version?: string; openapi_sha256?: string };
    };
    switch (body.drift) {
      case 'none':
      case 'additive':
        if (
          body.live &&
          (body.live.schema_version !== remote.changelog.schema_version ||
            body.live.openapi_sha256 !== remote.openapiSha256)
        ) {
          throw new PolarisSyncError('Polaris One sync check live contract does not match verified OpenAPI.');
        }
        pin = { schema_version: remote.changelog.schema_version, openapi_sha256: remote.openapiSha256 };
        return pin;
      case 'breaking':
        throw new PolarisSyncError('Polaris One schema drift is breaking.', 3);
      default:
        throw new PolarisSyncError('Polaris One schema check returned an unknown drift class.');
    }
  }

  return async function polarisFetch(input: string, init?: RequestInit): Promise<Response> {
    const method = (init?.method ?? 'GET').toUpperCase();
    if (preflightMutations && MUTATING_METHODS.has(method)) {
      await verifyDrift();
    }

    const response = await doFetch(input, { ...init, redirect: 'error' });
    const version = response.headers.get('x-polaris-schema-version')?.trim() ?? '';
    const hash = response.headers.get('x-polaris-openapi-hash')?.trim().toLowerCase() ?? '';

    if (!version || !hash) {
      if (requireHeaders) {
        throw new PolarisSyncError('Polaris One response is missing schema verification headers.');
      }
      return response;
    }

    if (version === pin.schema_version && hash === pin.openapi_sha256) {
      return response;
    }

    const verified = await verifyDrift();
    if (version !== verified.schema_version || hash !== verified.openapi_sha256) {
      throw new PolarisSyncError('Polaris One response headers do not match verified live contract.');
    }
    return response;
  };
}
