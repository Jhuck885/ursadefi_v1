import { PolarisSyncError } from './errors.ts';
import { decodeJson, defaultPoster } from './fetch.ts';
import { fetchVerifiedRemote, type RemoteOptions } from './remote.ts';
import { assertSafeBaseUrl, DEFAULT_BASE_URL, joinUrl } from './url.ts';

export type AdapterPin = { schema_version: string; openapi_sha256: string };

export function createPolarisAdapter(options: RemoteOptions & { pin: AdapterPin }) {
  let pin = { ...options.pin };

  return async function polarisFetch(input: string, init?: RequestInit): Promise<Response> {
    const response = await fetch(input, { ...init, redirect: 'error' });
    const version = response.headers.get('x-polaris-schema-version');
    const hash = response.headers.get('x-polaris-openapi-hash');
    if (!version || !hash) return response;
    if (version === pin.schema_version && hash === pin.openapi_sha256) return response;

    const remote = await fetchVerifiedRemote(options);
    const base = assertSafeBaseUrl(options.baseUrl ?? DEFAULT_BASE_URL, { allowTestInsecure: options.allowTestInsecure });
    const check = await defaultPoster(
      joinUrl(base, '/api/v1/polaris/sync/check'),
      JSON.stringify({ schema_version: pin.schema_version, openapi_sha256: pin.openapi_sha256 }),
    );
    const body = decodeJson(check.bytes, 'Sync check') as { drift?: string };
    switch (body.drift) {
      case 'none':
      case 'additive':
        pin = { schema_version: remote.changelog.schema_version, openapi_sha256: remote.openapiSha256 };
        return response;
      case 'breaking':
        throw new PolarisSyncError('Polaris One schema drift is breaking.', 3);
      default:
        throw new PolarisSyncError('Polaris One schema check returned an unknown drift class.');
    }
  };
}
