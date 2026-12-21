import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { POLARIS_AGENT_CARD } from './agent-card';
import {
  POLARIS_CHANGELOG_RELEASES,
  POLARIS_MCP_URL,
  POLARIS_OPENAPI_URL,
  POLARIS_SCHEMA_VERSION,
  polarisChangelog,
  polarisSchemaHeaders,
} from './changelog';
import { polarisOpenApiSha256, readPolarisOpenApiBytes } from './openapi-hash';
import { polarisAdminClient } from './supabase';
import { resetPolarisDemo } from './runtime';
import { scenarioRequest } from './fixtures';
import { verifyInvoice } from './verify';

describe('Polaris schema version and OpenAPI hash', () => {
  it('keeps changelog.ts, polaris-changelog.json, and polaris-openapi.json in lockstep', () => {
    const bytes = readPolarisOpenApiBytes();
    const hash = createHash('sha256').update(bytes).digest('hex');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(polarisOpenApiSha256()).toBe(hash);

    const headers = polarisSchemaHeaders();
    expect(headers['X-Polaris-Schema-Version']).toBe(POLARIS_SCHEMA_VERSION);
    expect(headers['X-Polaris-OpenAPI-Hash']).toBe(hash);

    const live = polarisChangelog();
    expect(live.schema_version).toBe(POLARIS_SCHEMA_VERSION);
    expect(live.openapi_sha256).toBe(hash);
    expect(live.openapi_url).toBe(POLARIS_OPENAPI_URL);
    expect(live.mcp_url).toBe(POLARIS_MCP_URL);
    expect(live.releases).toEqual(POLARIS_CHANGELOG_RELEASES);

    const published = JSON.parse(readFileSync('public/polaris-changelog.json', 'utf8')) as typeof live;
    expect(published).toEqual(live);

    const openapi = JSON.parse(bytes.toString('utf8')) as { paths: Record<string, unknown> };
    expect(openapi.paths['/api/v1/polaris/changelog']).toBeTruthy();
    expect(POLARIS_AGENT_CARD.changelogUrl).toBe('https://www.ursadefi.com/api/v1/polaris/changelog');
    expect(POLARIS_AGENT_CARD.schemaVersion).toBe(POLARIS_SCHEMA_VERSION);
  });
});

describe('duplicate-check persistence wording', () => {
  it('does not describe Postgres-backed demo receipts as an in-memory sandbox', async () => {
    const polarisLib = [
      readFileSync('src/lib/polaris/verify.ts', 'utf8'),
      readFileSync('src/lib/polaris/store.ts', 'utf8'),
      readFileSync('src/lib/polaris/request-store.ts', 'utf8'),
    ].join('\n');
    const polarisPage = readFileSync('src/app/products/polaris-one/page.tsx', 'utf8');
    expect(polarisLib).not.toContain('in-memory sandbox');
    expect(polarisPage).not.toContain('in-memory sandbox');

    resetPolarisDemo({ seedVelocity: true });
    const outcome = await verifyInvoice({
      tenantId: 'ten_demo',
      body: scenarioRequest('clean'),
      runtime: resetPolarisDemo({ seedVelocity: true }),
    });
    expect(outcome.kind).toBe('receipt');
    if (outcome.kind !== 'receipt') return;
    const evidence = outcome.receipt.checks.find((row) => row.id === 'duplicate')?.evidence.join(' ') ?? '';
    if (polarisAdminClient()) {
      expect(evidence).toContain('polaris_demo_receipts');
      expect(evidence).not.toContain('in-memory sandbox');
    } else {
      expect(evidence).toContain('process-local demo store');
    }
  });
});
