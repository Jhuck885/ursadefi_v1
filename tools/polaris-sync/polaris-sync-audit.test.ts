import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createPolarisAdapter } from './lib/adapter.ts';
import { runAdvise } from './lib/advise.ts';
import type { PolarisFetcher } from './lib/fetch.ts';
import { createMemoryStore } from './lib/receiver.ts';

function jsonBytes(value: unknown): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(value)}\n`);
}

function mockRemote(version = '2026-12-23.1'): { fetcher: PolarisFetcher; hash: string } {
  const openapiBytes = jsonBytes({ openapi: '3.1.0', paths: {}, components: { schemas: {} } });
  const hash = createHash('sha256').update(openapiBytes).digest('hex');
  const changelogBytes = jsonBytes({
    schema_version: version,
    openapi_sha256: hash,
    openapi_url: 'https://www.ursadefi.com/polaris-openapi.json',
    mcp_url: 'https://www.ursadefi.com/api/v1/polaris/mcp',
    releases: [
      {
        version,
        released_at: '2026-12-23',
        breaking: false,
        summary: 'Stage 2',
        changes: [],
      },
    ],
  });

  const fetcher: PolarisFetcher = async (url) => {
    if (url.endsWith('/api/v1/polaris/changelog')) {
      return {
        status: 200,
        headers: new Headers({
          'X-Polaris-OpenAPI-Hash': hash,
          'X-Polaris-Schema-Version': version,
        }),
        bytes: changelogBytes,
      };
    }
    return { status: 200, headers: new Headers(), bytes: openapiBytes };
  };
  return { fetcher, hash };
}

describe('polaris-sync audit fixes', () => {
  it('blocks mutating requests BEFORE execution on breaking drift and fails closed on missing headers', async () => {
    const remote = mockRemote();
    let executedCalls = 0;

    const breakingAdapter = createPolarisAdapter({
      pin: { schema_version: '2026-12-01.1', openapi_sha256: remote.hash },
      fetcher: remote.fetcher,
      poster: async () => ({
        status: 200,
        headers: new Headers(),
        bytes: jsonBytes({
          drift: 'breaking',
          live: { schema_version: '2026-12-23.1', openapi_sha256: remote.hash },
        }),
      }),
      fetchImpl: (async () => {
        executedCalls += 1;
        return new Response('{}', {
          status: 200,
          headers: {
            'X-Polaris-Schema-Version': '2026-12-23.1',
            'X-Polaris-OpenAPI-Hash': remote.hash,
          },
        });
      }) as typeof fetch,
      allowTestInsecure: true,
    });

    await expect(
      breakingAdapter('https://www.ursadefi.com/api/v1/polaris/verify', { method: 'POST', body: '{}' }),
    ).rejects.toThrow(/breaking/i);
    expect(executedCalls).toBe(0);

    const missingHeadersAdapter = createPolarisAdapter({
      pin: { schema_version: '2026-12-23.1', openapi_sha256: remote.hash },
      fetcher: remote.fetcher,
      fetchImpl: (async () => new Response('{}', { status: 200 })) as typeof fetch,
      allowTestInsecure: true,
    });

    await expect(
      missingHeadersAdapter('https://www.ursadefi.com/api/v1/polaris/agent-card'),
    ).rejects.toThrow(/missing schema verification headers/i);
  });

  it('stamps memory store entries with current time so long-lived receivers do not prune fresh deliveries', () => {
    let now = 0;
    const store = createMemoryStore(() => now);
    now = 10 * 24 * 60 * 60 * 1000;
    store.add('deliv_after_10_days');
    expect(store.has('deliv_after_10_days')).toBe(true);
  });

  it('writes sanitized Gemini migration advice via runAdvise', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'polaris-advise-'));
    const remote = mockRemote();
    writeFileSync(
      join(repo, '.polaris-schema.json'),
      `${JSON.stringify({ schema_version: '2026-12-23.1', openapi_sha256: remote.hash }, null, 2)}\n`,
    );

    const result = await runAdvise({
      repoRoot: repo,
      fetcher: remote.fetcher,
      allowTestInsecure: true,
      poster: async () => ({
        status: 200,
        headers: new Headers(),
        bytes: jsonBytes({
          classification: { drift: 'additive', reasons: [] },
          gemini_advisory: {
            configured: true,
            model: 'gemini-3.5-flash-lite',
            breaking_risk_probability: 0.12,
            summary: 'Additive update <script>alert(1)</script>',
            migration_steps: ['Regenerate .polaris-types.d.ts'],
            breaking_risk_notes: [],
          },
        }),
      }),
    });

    expect(result.gemini_configured).toBe(true);
    const md = readFileSync(result.advice_file, 'utf8');
    expect(md).toContain('gemini-3.5-flash-lite');
    expect(md).not.toContain('<script>');
  });
});
