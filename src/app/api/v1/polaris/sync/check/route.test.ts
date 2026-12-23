import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { GET, POST } from './route';
import { POLARIS_SCHEMA_VERSION } from '@/lib/polaris/changelog';
import { resetDurableLimits } from '@/lib/polaris/durable-limits';
import { polarisOpenApiSha256 } from '@/lib/polaris/openapi-hash';

afterEach(() => {
  resetDurableLimits();
});

describe('POST /api/v1/polaris/sync/check', () => {
  it('classifies the old pin as additive and the live pin as none', async () => {
    const additive = await POST(
      new Request('http://localhost/api/v1/polaris/sync/check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ schema_version: '2026-12-21.1' }),
      }),
    );
    expect(additive.status).toBe(200);
    expect(additive.headers.get('x-polaris-drift')).toBe('additive');
    expect(additive.headers.get('x-polaris-compatible')).toBe('true');
    const additiveBody = (await additive.json()) as { drift: string };
    expect(additiveBody.drift).toBe('additive');

    const none = await GET(
      new Request(
        `http://localhost/api/v1/polaris/sync/check?schema_version=${POLARIS_SCHEMA_VERSION}&openapi_sha256=${polarisOpenApiSha256()}`,
      ),
    );
    expect(none.status).toBe(200);
    expect(((await none.json()) as { drift: string }).drift).toBe('none');
  });

  it('rejects unknown fields, bad versions, and oversized multibyte bodies', async () => {
    const unknown = await POST(
      new Request('http://localhost/api/v1/polaris/sync/check', {
        method: 'POST',
        body: JSON.stringify({ schema_version: POLARIS_SCHEMA_VERSION, extra: true }),
      }),
    );
    expect(unknown.status).toBe(400);

    const bad = await POST(
      new Request('http://localhost/api/v1/polaris/sync/check', {
        method: 'POST',
        body: JSON.stringify({ schema_version: 'nope' }),
      }),
    );
    expect(bad.status).toBe(400);

    const multibyte = '{"schema_version":"2026-12-23.1","pad":"' + '你'.repeat(1400) + '"}';
    expect(multibyte.length).toBeLessThanOrEqual(4096);
    expect(Buffer.byteLength(multibyte, 'utf8')).toBeGreaterThan(4096);
    const tooBig = await POST(
      new Request('http://localhost/api/v1/polaris/sync/check', {
        method: 'POST',
        body: multibyte,
      }),
    );
    expect(tooBig.status).toBe(413);
  });
});
