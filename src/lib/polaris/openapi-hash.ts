import { readFileSync } from 'fs';
import { join } from 'path';
import { sha256Hex } from './hash';

/** Reads the exact on-disk bytes of `public/polaris-openapi.json`. */
export function readPolarisOpenApiBytes(): Buffer {
  return readFileSync(join(process.cwd(), 'public', 'polaris-openapi.json'));
}

/**
 * Shared helper for `X-Polaris-OpenAPI-Hash` and changelog `openapi_sha256`.
 * Always the lowercase hex SHA-256 of the exact `public/polaris-openapi.json` bytes.
 */
export function polarisOpenApiSha256(): string {
  return sha256Hex(readPolarisOpenApiBytes());
}
