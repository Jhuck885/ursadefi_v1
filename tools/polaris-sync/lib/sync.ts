import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { PolarisSyncError } from './errors.ts';
import { containPath, resolveRepoRoot } from './paths.ts';
import { fetchVerifiedRemote, type RemoteOptions } from './remote.ts';
import { sanitizeRemoteText } from './sanitize.ts';
import { scanRepo, formatScanMarkdown, type ScanReport } from './scan.ts';
import { generatePolarisTypes } from './types-gen.ts';
import type { ChangelogChange } from './validate.ts';

const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

export type SyncOptions = RemoteOptions & {
  repoRoot: string;
  typesOut?: string;
  testExec?: string;
  testArgs?: string[];
  prTitleFile?: string;
  prBodyFile?: string;
  applyRenames?: boolean;
};

export type SyncResult = {
  schema_version: string;
  openapi_sha256: string;
  types_out: string;
  pin_path: string;
  pr_title_file: string;
  pr_body_file: string;
  scan: ScanReport;
  replacements: number;
};

export function writeContained(root: string, requested: string, contents: string, label: string): string {
  const target = containPath(root, requested, label);
  mkdirSync(dirname(target), { recursive: true });
  const again = containPath(root, requested, label);
  writeFileSync(again, contents, 'utf8');
  return again;
}

function applySafeReplacements(root: string, report: ScanReport, changes: ChangelogChange[]): number {
  let replacements = 0;
  const mapped = changes.filter((change) => change.kind === 'rename_field');
  if (mapped.length === 0) return 0;

  const files = [...new Set(report.hits.map((hit) => hit.file))];
  for (const file of files) {
    const path = containPath(root, file, 'Replacement file');
    let text = readFileSync(path, 'utf8');
    let changed = false;
    for (const change of mapped) {
      const [from, to] = change.field.split('->').map((part) => part.trim());
      if (!from || !to || !IDENT_RE.test(from) || !IDENT_RE.test(to)) continue;
      const next = text.replace(new RegExp('\\b' + from + '\\b', 'g'), to);
      if (next !== text) {
        text = next;
        changed = true;
        replacements += 1;
      }
    }
    if (changed) writeFileSync(path, text, 'utf8');
  }
  return replacements;
}

function runCustomerTests(execPath: string, args: string[]): void {
  if (execPath.includes('\0') || args.some((arg) => arg.includes('\0'))) {
    throw new PolarisSyncError('Test command contains an invalid argument.');
  }
  const result = spawnSync(execPath, args, {
    stdio: 'inherit',
    shell: false,
  });
  if (result.error) {
    throw new PolarisSyncError('Customer test command failed to start: ' + result.error.message);
  }
  if (result.status !== 0) {
    throw new PolarisSyncError('Customer test command exited with status ' + String(result.status ?? 1) + '.');
  }
}

export function buildPrTitle(schemaVersion: string): string {
  return 'Update Polaris One schema pin to ' + sanitizeRemoteText(schemaVersion, 40);
}

export function buildPrBody(args: {
  schemaVersion: string;
  openapiSha256: string;
  summary?: string;
  scan: ScanReport;
  changes: ChangelogChange[];
}): string {
  const lines: string[] = [];
  lines.push('## Polaris One schema sync');
  lines.push('');
  lines.push('schema_version: ' + sanitizeRemoteText(args.schemaVersion, 40));
  lines.push('openapi_sha256: ' + sanitizeRemoteText(args.openapiSha256, 64));
  lines.push('');
  lines.push('This draft pull request updates the pinned Polaris One schema after a verified changelog and OpenAPI hash check.');
  lines.push('Review the call sites below before merging. polaris-sync does not merge this pull request.');
  lines.push('');
  if (args.summary) {
    lines.push(sanitizeRemoteText(args.summary, 400));
    lines.push('');
  }
  lines.push(formatScanMarkdown(args.scan).trimEnd());
  lines.push('');
  lines.push('## Migration hints');
  lines.push('');
  if (args.changes.length === 0) {
    lines.push('No changelog migration hints were published for this schema version.');
  } else {
    for (const change of args.changes) {
      lines.push(
        '- ' +
          sanitizeRemoteText(change.method, 16) +
          ' ' +
          sanitizeRemoteText(change.path, 120) +
          ' / ' +
          sanitizeRemoteText(change.kind, 40) +
          ' / ' +
          sanitizeRemoteText(change.field, 80) +
          ': ' +
          sanitizeRemoteText(change.migration_hint, 300),
      );
    }
  }
  lines.push('');
  return lines.join('\n') + '\n';
}

export async function runSync(options: SyncOptions): Promise<SyncResult> {
  const root = resolveRepoRoot(options.repoRoot);
  const remote = await fetchVerifiedRemote(options);
  const scan = scanRepo(root);
  const latest = remote.changelog.releases.find((release) => release.version === remote.changelog.schema_version);
  const changes = latest?.changes ?? [];

  const pinPath = writeContained(
    root,
    '.polaris-schema.json',
    JSON.stringify(
      {
        schema_version: remote.changelog.schema_version,
        openapi_sha256: remote.openapiSha256,
      },
      null,
      2,
    ) + '\n',
    'Schema pin',
  );

  const typesOut = options.typesOut ?? '.polaris-types.d.ts';
  const typesPath = writeContained(root, typesOut, generatePolarisTypes(remote.openapiRaw), 'Types output');
  const replacements = options.applyRenames ? applySafeReplacements(root, scan, changes) : 0;

  if (options.testExec) {
    runCustomerTests(options.testExec, options.testArgs ?? []);
  }

  const titleFile = options.prTitleFile ?? '.polaris-sync/pr-title.txt';
  const bodyFile = options.prBodyFile ?? '.polaris-sync/pr-body.md';
  const prTitleFile = writeContained(root, titleFile, buildPrTitle(remote.changelog.schema_version) + '\n', 'PR title file');
  const prBodyFile = writeContained(
    root,
    bodyFile,
    buildPrBody({
      schemaVersion: remote.changelog.schema_version,
      openapiSha256: remote.openapiSha256,
      scan,
      summary: latest?.summary,
      changes,
    }),
    'PR body file',
  );

  return {
    schema_version: remote.changelog.schema_version,
    openapi_sha256: remote.openapiSha256,
    types_out: typesPath,
    pin_path: pinPath,
    pr_title_file: prTitleFile,
    pr_body_file: prBodyFile,
    scan,
    replacements,
  };
}
