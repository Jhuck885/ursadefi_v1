# Polaris One self-maintaining integration (`polaris-sync`)

Polaris One publishes a versioned OpenAPI document and a machine-readable changelog. Customer repositories can pin that schema and open a reviewable draft pull request when the pin drifts.

This document describes the public contract and the customer-hosted `polaris-sync` tool. It does not change Ursa Invoice routes or discovery files.

## Public contract

- Changelog API: `GET https://www.ursadefi.com/api/v1/polaris/changelog`
- Static changelog: `https://www.ursadefi.com/polaris-changelog.json`
- OpenAPI: `https://www.ursadefi.com/polaris-openapi.json`
- MCP: `https://www.ursadefi.com/api/v1/polaris/mcp`

`GET /api/v1/polaris/changelog` returns:

- `schema_version`
- `openapi_sha256` — lowercase hex SHA-256 of the exact `polaris-openapi.json` bytes
- `openapi_url`
- `mcp_url`
- `releases[]` with `version`, `released_at`, `breaking`, `summary`, and `changes[]` (`path`, `method`, `kind`, `field`, `migration_hint`)

Every `/api/v1/polaris/*` response includes:

- `X-Polaris-Schema-Version`
- `X-Polaris-OpenAPI-Hash`

A client should treat a missing `X-Polaris-OpenAPI-Hash` header, or any mismatch among the fetched OpenAPI bytes, that header, and `changelog.openapi_sha256`, as a failed check.

## Customer pin

Store the verified pin in the customer repository:

```json
{
  "schema_version": "2026-12-23.1",
  "openapi_sha256": "<64 lowercase hex characters>"
}
```

Copy `tools/polaris-sync/` into the customer repository, or vendor the same files. The tool uses Node.js only. It does not send customer source, repository names, or Polaris API keys to Polaris One. It performs read-only public `GET` requests to `/api/v1/polaris/changelog` and `/polaris-openapi.json`.

Default origin: `https://www.ursadefi.com`. A custom `--base-url` must use `https://` and must not target loopback, link-local, or private addresses.

## Commands

From the customer repository root:

```bash
node tools/polaris-sync/cli.mjs check
node tools/polaris-sync/cli.mjs scan
node tools/polaris-sync/cli.mjs sync
```

### `check`

Compares `.polaris-schema.json` with the live changelog and OpenAPI document.

- Exit `0` when `schema_version` and `openapi_sha256` are unchanged
- Exit `2` when the pin is missing or drifted
- Exit `1` when the remote documents fail validation or the three OpenAPI hashes do not match

`--json` prints the structured result.

### `scan`

Walks the repository and reports:

- `/api/v1/polaris/*` HTTP calls
- MCP tools `polaris_verify_invoice`, `polaris_consume_receipt`, and `polaris_get_policy_summary`
- Polaris receipt and policy fields such as `policy_id`, `verdict`, `receipt_jti`, and `X-Polaris-Schema-Version`

The walk skips `node_modules`, `.git`, `.next`, `dist`, `build`, `out`, `coverage`, `.env*`, binary files, files larger than 1,000,000 bytes, and symlinks that escape the repository root.

### `sync`

After the same hash verification as `check`, `sync`:

1. Writes `.polaris-schema.json`
2. Regenerates `.polaris-types.d.ts` (override with `--types-out`, confined to the repository root)
3. Applies only mapped `rename_field` replacements whose field names are simple identifiers
4. Writes `.polaris-sync/pr-title.txt` and `.polaris-sync/pr-body.md`

`--test-exec` and repeated `--test-arg` run a customer-supplied local test command only when those flags are passed. Remote changelog or OpenAPI text is never used as a command, filename, or shell fragment.

## GitHub Action template

Copy `tools/polaris-sync/polaris-sync.workflow.yml` to `.github/workflows/polaris-sync.yml`.

The template:

- Sets top-level `permissions: {}` and grants the job only `contents: write` and `pull-requests: write`
- Triggers on `schedule`, `workflow_dispatch`, and `repository_dispatch` (`polaris-schema-changed`)
- Pins `actions/checkout` to `3d3c42e5aac5ba805825da76410c181273ba90b1` (v7.0.1)
- Pins `actions/setup-node` to `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` (v7.2.0)
- Classifies drift with `check --classify`, which calls `POST /api/v1/polaris/sync/check` without `uses`
- On additive drift runs `adapt` and may open a non-draft pull request labeled `polaris-sync:additive`
- On breaking drift opens a draft pull request labeled `polaris-sync:breaking` and fails the job
- Validates `schema_version` against `^[0-9]{4}-[0-9]{2}-[0-9]{2}\.[0-9]+$`
- Uses the branch name `polaris-sync/<schema_version>`
- Reuses an existing open pull request for that branch
- Ignores `repository_dispatch` payload contents and re-verifies the live contract
- Does not merge, does not push to `main`, and does not require a Polaris API key

Review the pull request before merging. Polaris One does not receive the customer repository contents.

## Stage 2: live checks, webhooks, and adaptation

Schema version `2026-12-23.1` adds:

- `POST`/`GET /api/v1/polaris/sync/check` — public drift classification (`none` / `additive` / `breaking`)
- Tenant webhook registry under `/api/v1/polaris/sync/webhooks`
- `POST /api/v1/polaris/sync/dispatch` — records the deployed schema and flushes deliveries

`vercel.json` is unchanged. Stage 2 adds no cron. Operators call `POST /sync/dispatch` after each deploy and may call it again later to flush retries. Retry latency is bounded by dispatch frequency. The customer workflow daily poll remains the fallback.

### Tenant provisioning

Webhook management requires a `polaris_tenants` row. Env-key tenants from `POLARIS_API_KEYS` authenticate as `mode: tenant` without that row; those callers receive `403 tenant_not_provisioned`. Operators insert one active `polaris_tenants` row before a tenant can register webhooks. There is no auto-provisioning.

### Webhook secrets

Create and rotate responses return `signing_secret` once. Secrets use the form `whsec_` plus unpadded base64url of 32 CSPRNG bytes. HMAC keys are the UTF-8 bytes of the full `whsec_…` string. At rest, secrets are AES-256-GCM encrypted with `POLARIS_SYNC_SECRET_ENC_KEY` (standard base64 of exactly 32 bytes). Missing or invalid keys fail closed with `503`.

`POST /sync/webhooks/{webhookId}/test` is limited to 5 calls / 15 min per tenant and 1 call / 60 s per endpoint.

### Customer receiver

`node tools/polaris-sync/cli.mjs receive` verifies HMAC headers, rejects timestamp skew over 300 seconds, and treats a repeated `X-Polaris-Webhook-Id` as an idempotent `200` `{ "ok": true, "duplicate": true }` with no side effects.

The default processed-id cache is in memory and resets on restart, so a retry after restart can re-trigger `adapt` or `repository_dispatch`. Both are idempotent: `adapt` is a no-op once the pin matches live, and the workflow re-verifies live. Set `POLARIS_SYNC_RECEIVER_STATE_PATH` to persist processed ids as JSON lines (file mode `0600`, pruned to 7 days). The receiver refuses to start if that path is set but unwritable.

`adapt`, `check --classify`, the runtime adapter, webhook drift computation, and the GitHub workflow call `/sync/check` without `uses`, so automation never downgrades `breaking` to `additive`. Changelog-derived PR text is sanitized and capped.

### Advisory drift analysis (`advise`)

`POST /api/v1/polaris/sync/advise` and `node tools/polaris-sync/cli.mjs advise` combine deterministic drift classification and structural OpenAPI diffing with an optional free-tier Gemini migration advisor (`gemini-3.5-flash-lite` + `gemini-decision-2`) when `GEMINI_API_KEY` is configured on the server. Customer source code is never uploaded; only public schema metadata is inspected, and Gemini output is strictly advisory (it never downgrades a `breaking` classification).

The runtime adapter (`createPolarisAdapter`) fails closed when `X-Polaris-Schema-Version` or `X-Polaris-OpenAPI-Hash` headers are missing and pre-flights mutating requests so `breaking` drift aborts before execution.
