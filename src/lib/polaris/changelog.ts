import { polarisOpenApiSha256 } from './openapi-hash';

export const POLARIS_SCHEMA_VERSION = '2026-12-23.2';
export const POLARIS_OPENAPI_URL = 'https://www.ursadefi.com/polaris-openapi.json';
export const POLARIS_MCP_URL = 'https://www.ursadefi.com/api/v1/polaris/mcp';
export const POLARIS_CHANGELOG_URL = 'https://www.ursadefi.com/api/v1/polaris/changelog';
export const POLARIS_CHANGELOG_STATIC_URL = 'https://www.ursadefi.com/polaris-changelog.json';

export type PolarisChangelogChange = {
  path: string;
  method: string;
  kind: string;
  field: string;
  migration_hint: string;
};

export type PolarisChangelogRelease = {
  version: string;
  released_at: string;
  breaking: boolean;
  summary: string;
  changes: PolarisChangelogChange[];
};

export type PolarisChangelog = {
  schema_version: string;
  openapi_sha256: string;
  openapi_url: string;
  mcp_url: string;
  releases: PolarisChangelogRelease[];
};

export const POLARIS_CHANGELOG_RELEASES: PolarisChangelogRelease[] = [
  {
    version: '2026-12-21.1',
    released_at: '2026-12-21',
    breaking: false,
    summary:
      'Add a machine-readable changelog and emit X-Polaris-Schema-Version and X-Polaris-OpenAPI-Hash on Polaris One API responses.',
    changes: [
      {
        path: '/api/v1/polaris/changelog',
        method: 'GET',
        kind: 'added',
        field: 'schema_version',
        migration_hint:
          'Pin schema_version and openapi_sha256 from GET /api/v1/polaris/changelog. Confirm the OpenAPI bytes hash matches both the changelog body and the X-Polaris-OpenAPI-Hash header.',
      },
      {
        path: '/api/v1/polaris/verify',
        method: 'POST',
        kind: 'added',
        field: 'X-Polaris-Schema-Version',
        migration_hint: 'Read X-Polaris-Schema-Version and X-Polaris-OpenAPI-Hash on Polaris One API responses.',
      },
      {
        path: '/api/v1/polaris/mcp',
        method: 'POST',
        kind: 'added',
        field: 'X-Polaris-OpenAPI-Hash',
        migration_hint: 'Treat a missing or mismatched X-Polaris-OpenAPI-Hash as a failed schema check.',
      },
    ],
  },
  {
    version: '2026-12-23.1',
    released_at: '2026-12-23',
    breaking: false,
    summary:
      'Add polaris-sync Stage 2 live contract checks, classified drift, and tenant-managed schema-change webhooks.',
    changes: [
      {
        path: '/api/v1/polaris/sync/check',
        method: 'POST',
        kind: 'added',
        field: 'drift',
        migration_hint:
          'POST /api/v1/polaris/sync/check with the pinned schema_version to classify drift as none, additive, or breaking. Automation must omit uses.',
      },
      {
        path: '/api/v1/polaris/sync/webhooks',
        method: 'POST',
        kind: 'added',
        field: 'signing_secret',
        migration_hint:
          'Register an HTTPS webhook to receive signed schema.changed notices. Re-verify live hashes before acting; the webhook is a hint only.',
      },
      {
        path: '/api/v1/polaris/sync/dispatch',
        method: 'POST',
        kind: 'added',
        field: 'event_id',
        migration_hint:
          'Operators call POST /api/v1/polaris/sync/dispatch after each deploy to record the live schema and flush webhook deliveries.',
      },
    ],
  },
  {
    version: POLARIS_SCHEMA_VERSION,
    released_at: '2026-12-23',
    breaking: false,
    summary:
      'Add Polaris-VLM (Gemma 4 Apache 2.0) universal agentic transaction scanning, MCP tools, and hands-off human-escalation resume.',
    changes: [
      {
        path: '/api/v1/polaris/scan',
        method: 'POST',
        kind: 'added',
        field: 'allowed_to_execute',
        migration_hint:
          'Call POST /api/v1/polaris/scan (or MCP tool polaris_scan_transaction) for SAP, Salesforce, AP, payment, and browser-agent transactions.',
      },
      {
        path: '/api/v1/polaris/escalations/{caseId}',
        method: 'GET',
        kind: 'added',
        field: 'execution_decision',
        migration_hint:
          'Poll GET /api/v1/polaris/escalations/{caseId} (or MCP tool polaris_get_escalation_status) to resume on PROCEED or abort on ABORT after human review.',
      },
      {
        path: '/api/v1/polaris/vlm-health',
        method: 'GET',
        kind: 'added',
        field: 'healthy',
        migration_hint:
          'Optional health probe for the Gemma 4 VLM service; verification fails closed to ESCALATE when offline.',
      },
    ],
  },
];

export function polarisSchemaHeaders(): Record<string, string> {
  return {
    'X-Polaris-Schema-Version': POLARIS_SCHEMA_VERSION,
    'X-Polaris-OpenAPI-Hash': polarisOpenApiSha256(),
  };
}

export function polarisChangelog(): PolarisChangelog {
  return {
    schema_version: POLARIS_SCHEMA_VERSION,
    openapi_sha256: polarisOpenApiSha256(),
    openapi_url: POLARIS_OPENAPI_URL,
    mcp_url: POLARIS_MCP_URL,
    releases: POLARIS_CHANGELOG_RELEASES,
  };
}
