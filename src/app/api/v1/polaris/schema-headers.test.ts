import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { GET as getAgentCard } from './agent-card/route';
import { GET as getChangelog } from './changelog/route';
import { GET as getMcp, POST as postMcp } from './mcp/route';
import { POST as postLead } from './leads/route';
import { POST as postPilot } from './pilot-requests/route';
import { POST as consumeReceipt } from './receipts/consume/route';
import { POST as postVerify } from './verify/route';
import { POST as postSyncCheck } from './sync/check/route';
import { GET as getSyncWebhooks } from './sync/webhooks/route';
import { POST as postSyncDispatch } from './sync/dispatch/route';
import { POLARIS_SCHEMA_VERSION } from '@/lib/polaris/changelog';
import { DEMO_SANDBOX_KEY } from '@/lib/polaris/demo-public';
import { scenarioRequest } from '@/lib/polaris/fixtures';
import { resetPolarisDemo } from '@/lib/polaris/runtime';

const HASH = createHash('sha256').update(readFileSync('public/polaris-openapi.json')).digest('hex');

function expectSchemaHeaders(response: Response) {
  expect(response.headers.get('x-polaris-schema-version')).toBe(POLARIS_SCHEMA_VERSION);
  expect(response.headers.get('x-polaris-openapi-hash')).toBe(HASH);
}

beforeEach(() => {
  resetPolarisDemo({ seedVelocity: true });
});

describe('Polaris schema headers', () => {
  it('emits schema headers on verify success and error responses', async () => {
    const ok = await postVerify(
      new Request('http://localhost/api/v1/polaris/verify', {
        method: 'POST',
        headers: { Authorization: `Bearer ${DEMO_SANDBOX_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(scenarioRequest('clean')),
      }),
    );
    expect(ok.status).toBe(200);
    expectSchemaHeaders(ok);

    const unauthorized = await postVerify(
      new Request('http://localhost/api/v1/polaris/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scenarioRequest('clean')),
      }),
    );
    expect(unauthorized.status).toBe(401);
    expectSchemaHeaders(unauthorized);
  });

  it('emits schema headers on consume, mcp, agent-card, changelog, pilot-requests, and leads', async () => {
    const consume = await consumeReceipt(
      new Request('http://localhost/api/v1/polaris/receipts/consume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jti: 'missing' }),
      }),
    );
    expect(consume.status).toBe(401);
    expectSchemaHeaders(consume);

    const mcp = await postMcp(
      new Request('http://localhost/api/v1/polaris/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
      }),
    );
    expect(mcp.status).toBe(200);
    expectSchemaHeaders(mcp);

    const mcpGet = await getMcp();
    expect(mcpGet.status).toBe(405);
    expectSchemaHeaders(mcpGet);

    const card = await getAgentCard();
    expect(card.status).toBe(200);
    expectSchemaHeaders(card);

    const changelog = await getChangelog();
    expect(changelog.status).toBe(200);
    expectSchemaHeaders(changelog);

    const pilot = await postPilot(
      new Request('https://www.ursadefi.com/api/v1/polaris/pilot-requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
    );
    expect(pilot.status).toBeGreaterThanOrEqual(400);
    expectSchemaHeaders(pilot);

    const lead = await postLead(
      new Request('https://www.ursadefi.com/api/v1/polaris/leads', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
    );
    expect(lead.status).toBeGreaterThanOrEqual(400);
    expectSchemaHeaders(lead);
  });

  it('emits schema headers on sync check, webhook, and dispatch routes', async () => {
    const check = await postSyncCheck(
      new Request('http://localhost/api/v1/polaris/sync/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schema_version: POLARIS_SCHEMA_VERSION }),
      }),
    );
    expect(check.status).toBe(200);
    expectSchemaHeaders(check);

    const webhooks = await getSyncWebhooks(new Request('http://localhost/api/v1/polaris/sync/webhooks'));
    expect(webhooks.status).toBe(401);
    expectSchemaHeaders(webhooks);

    const dispatch = await postSyncDispatch(
      new Request('http://localhost/api/v1/polaris/sync/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }),
    );
    expect(dispatch.status).toBeGreaterThanOrEqual(400);
    expectSchemaHeaders(dispatch);
  });
});
