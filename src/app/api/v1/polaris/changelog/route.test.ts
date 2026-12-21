import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { GET } from './route';
import { POLARIS_SCHEMA_VERSION } from '@/lib/polaris/changelog';

describe('GET /api/v1/polaris/changelog', () => {
  it('returns the changelog, matching OpenAPI hash, and schema headers', async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=60');
    expect(response.headers.get('x-polaris-schema-version')).toBe(POLARIS_SCHEMA_VERSION);

    const bytes = readFileSync('public/polaris-openapi.json');
    const hash = createHash('sha256').update(bytes).digest('hex');
    expect(response.headers.get('x-polaris-openapi-hash')).toBe(hash);

    const body = (await response.json()) as {
      schema_version: string;
      openapi_sha256: string;
      openapi_url: string;
      mcp_url: string;
      releases: Array<{
        version: string;
        released_at: string;
        breaking: boolean;
        summary: string;
        changes: Array<{ path: string; method: string; kind: string; field: string; migration_hint: string }>;
      }>;
    };
    expect(body.schema_version).toBe(POLARIS_SCHEMA_VERSION);
    expect(body.openapi_sha256).toBe(hash);
    expect(body.openapi_url).toBe('https://www.ursadefi.com/polaris-openapi.json');
    expect(body.mcp_url).toBe('https://www.ursadefi.com/api/v1/polaris/mcp');
    expect(body.releases.length).toBeGreaterThan(0);
    expect(body.releases[0]?.changes[0]).toEqual(
      expect.objectContaining({
        path: expect.any(String),
        method: expect.any(String),
        kind: expect.any(String),
        field: expect.any(String),
        migration_hint: expect.any(String),
      }),
    );
  });
});
