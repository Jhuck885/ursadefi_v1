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
  "schema_version": "2026-12-21.1",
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
- Triggers on `schedule` and `workflow_dispatch` only
- Pins `actions/checkout` to `3d3c42e5aac5ba805825da76410c181273ba90b1` (v7.0.1)
- Pins `actions/setup-node` to `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` (v7.2.0)
- Runs `check`, and on drift runs `scan` and `sync`
- Validates `schema_version` against `^[0-9]{4}-[0-9]{2}-[0-9]{2}\.[0-9]+$`
- Uses the branch name `polaris-sync/<schema_version>`
- Reuses an existing open pull request for that branch
- Opens a draft pull request with `gh pr create --draft --title "Update Polaris One schema pin to ${SCHEMA_VERSION}" --body-file ...`, using the regex-validated schema version
- Does not merge, does not push to `main`, and does not require a Polaris API key

Review the draft pull request before merging. Polaris One does not receive the customer repository contents.
