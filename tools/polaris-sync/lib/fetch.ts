import { PolarisSyncError } from './errors.ts';

export const MAX_RESPONSE_BYTES = 2_000_000;
export const FETCH_TIMEOUT_MS = 15_000;

export type FetchedResource = {
  status: number;
  headers: Headers;
  bytes: Uint8Array;
};

export type PolarisFetcher = (url: string) => Promise<FetchedResource>;

async function readCapped(response: Response): Promise<Uint8Array> {
  const declared = response.headers.get('content-length');
  if (declared && Number(declared) > MAX_RESPONSE_BYTES) {
    throw new PolarisSyncError('Remote response exceeds the size cap.');
  }
  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer());
    if (buf.byteLength > MAX_RESPONSE_BYTES) {
      throw new PolarisSyncError('Remote response exceeds the size cap.');
    }
    return buf;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new PolarisSyncError('Remote response exceeds the size cap.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export const defaultFetcher: PolarisFetcher = async (url: string) => {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Accept: 'application/json, application/octet-stream;q=0.8' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'fetch failed';
    throw new PolarisSyncError(`Failed to fetch ${url}: ${message}`);
  }
  const bytes = await readCapped(response);
  return { status: response.status, headers: response.headers, bytes };
};

export const defaultPoster = async (url: string, body: string): Promise<FetchedResource> => {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'fetch failed';
    throw new PolarisSyncError(`Failed to fetch ${url}: ${message}`);
  }
  const bytes = await readCapped(response);
  return { status: response.status, headers: response.headers, bytes };
};

export function decodeJson(bytes: Uint8Array, label: string): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
  } catch {
    throw new PolarisSyncError(`${label} is not valid JSON.`);
  }
}
