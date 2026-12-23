import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { POLARIS_SCHEMA_VERSION } from './changelog';
import { classifyDrift } from './sync-drift';
import { polarisOpenApiSha256 } from './openapi-hash';

const liveHash = polarisOpenApiSha256();

describe('drift classification', () => {
  it('returns none, additive, and breaking for the live matrix', () => {
    expect(classifyDrift({ schema_version: POLARIS_SCHEMA_VERSION, openapi_sha256: liveHash }).drift).toBe('none');
    expect(classifyDrift({ schema_version: '2026-12-21.1' }).drift).toBe('additive');
    expect(classifyDrift({ schema_version: POLARIS_SCHEMA_VERSION, openapi_sha256: 'a'.repeat(64) }).drift).toBe('breaking');
    expect(classifyDrift({ schema_version: '2026-12-01.1' }).drift).toBe('breaking');
    expect(classifyDrift({ schema_version: '2026-12-24.1' }).drift).toBe('breaking');
  });

  it('treats unknown kinds as breaking and can narrow with uses on the server', () => {
    const releases = [
      {
        version: '2026-12-21.1',
        released_at: '2026-12-21',
        breaking: false,
        summary: 'base',
        changes: [],
      },
      {
        version: '2026-12-23.1',
        released_at: '2026-12-23',
        breaking: false,
        summary: 'unknown',
        changes: [
          {
            path: '/api/v1/polaris/verify',
            method: 'POST',
            kind: 'mystery',
            field: 'x',
            migration_hint: 'review',
          },
        ],
      },
    ];
    expect(
      classifyDrift(
        { schema_version: '2026-12-21.1' },
        { liveVersion: '2026-12-23.1', liveHash, releases },
      ).drift,
    ).toBe('breaking');

    const narrowed = classifyDrift(
      { schema_version: '2026-12-21.1', uses: ['/api/v1/polaris/mcp'] },
      {
        liveVersion: '2026-12-23.1',
        liveHash,
        releases: [
          releases[0]!,
          {
            ...releases[1]!,
            changes: [
              {
                path: '/api/v1/polaris/verify',
                method: 'POST',
                kind: 'removed',
                field: 'jti',
                migration_hint: 'stop using jti',
              },
            ],
          },
        ],
      },
    );
    expect(narrowed.drift).toBe('additive');
  });
});
