import { POLARIS_CHANGELOG_RELEASES, POLARIS_SCHEMA_VERSION, type PolarisChangelogChange, type PolarisChangelogRelease } from './changelog';
import { polarisOpenApiSha256 } from './openapi-hash';

export const SCHEMA_VERSION_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}\.[0-9]+$/;
export const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

export const ADDITIVE_KINDS = new Set([
  'added',
  'added_optional_field',
  'added_endpoint',
  'added_enum_value',
  'deprecated',
  'docs',
]);

export const BREAKING_KINDS = new Set([
  'removed',
  'rename_field',
  'type_changed',
  'required_added',
  'enum_value_removed',
  'constraint_tightened',
]);

export type DriftClass = 'none' | 'additive' | 'breaking';

export type SyncCheckInput = {
  schema_version: string;
  openapi_sha256?: string;
  uses?: string[];
};

export type SyncDirective = {
  action: 'regenerate_types' | 'update_pin' | 'rename_field' | 'review_call_sites' | 'halt_and_review';
  path?: string;
  method?: string;
  field?: string;
  detail: string;
};

export type SyncCheckResult = {
  drift: DriftClass;
  pinned: { schema_version: string; openapi_sha256: string | null };
  live: { schema_version: string; openapi_sha256: string };
  releases: Array<{ version: string; breaking: boolean; summary: string }>;
  diff: { added: string[]; removed: string[]; changed: string[]; renamed: string[] };
  directives: SyncDirective[];
  reasons: string[];
  deprecatedPaths: string[];
};

const MAX_TEXT = 500;
const MAX_ENTRIES = 50;

export function sanitizeChangelogText(value: string, max = MAX_TEXT): string {
  const stripped = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  const escaped = stripped
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/`/g, "'")
    .replace(/\$/g, '&#36;')
    .replace(/\|/g, '&#124;');
  const collapsed = escaped.replace(/\n{3,}/g, '\n\n').trim();
  if (collapsed.length <= max) return collapsed;
  return `${collapsed.slice(0, max - 1)}…`;
}

function capList(values: string[]): string[] {
  return values.slice(0, MAX_ENTRIES).map((value) => sanitizeChangelogText(value));
}

export function compareSchemaVersions(left: string, right: string): number {
  const parse = (value: string): [string, number] | null => {
    const match = /^([0-9]{4}-[0-9]{2}-[0-9]{2})\.([0-9]+)$/.exec(value);
    if (!match) return null;
    return [match[1]!, Number(match[2])];
  };
  const a = parse(left);
  const b = parse(right);
  if (!a || !b) return left === right ? 0 : left < right ? -1 : 1;
  if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1;
  return a[1] === b[1] ? 0 : a[1] < b[1] ? -1 : 1;
}

function changeTouchesUses(change: PolarisChangelogChange, uses: string[] | undefined): boolean {
  if (!uses || uses.length === 0) return true;
  return uses.some((entry) => entry === change.path || entry === change.field || change.path.includes(entry));
}

function classifyKind(kind: string): DriftClass {
  if (BREAKING_KINDS.has(kind)) return 'breaking';
  if (ADDITIVE_KINDS.has(kind)) return 'additive';
  return 'breaking';
}

function changeLabel(change: PolarisChangelogChange): string {
  return `${change.method} ${change.path} ${change.kind} ${change.field}`.trim();
}

export function classifyDrift(
  input: SyncCheckInput,
  options?: {
    liveVersion?: string;
    liveHash?: string;
    releases?: PolarisChangelogRelease[];
  },
): SyncCheckResult {
  const liveVersion = options?.liveVersion ?? POLARIS_SCHEMA_VERSION;
  const liveHash = options?.liveHash ?? polarisOpenApiSha256();
  const releases = options?.releases ?? POLARIS_CHANGELOG_RELEASES;
  const pinnedHash = input.openapi_sha256 ?? null;
  const reasons: string[] = [];
  const known = new Set(releases.map((release) => release.version));

  const emptyDiff = { added: [] as string[], removed: [] as string[], changed: [] as string[], renamed: [] as string[] };

  const finish = (
    drift: DriftClass,
    ranged: PolarisChangelogRelease[],
    diff: SyncCheckResult['diff'],
    directives: SyncDirective[],
    deprecatedPaths: string[],
  ): SyncCheckResult => ({
    drift,
    pinned: { schema_version: input.schema_version, openapi_sha256: pinnedHash },
    live: { schema_version: liveVersion, openapi_sha256: liveHash },
    releases: ranged.slice(0, MAX_ENTRIES).map((release) => ({
      version: release.version,
      breaking: release.breaking,
      summary: sanitizeChangelogText(release.summary),
    })),
    diff: {
      added: capList(diff.added),
      removed: capList(diff.removed),
      changed: capList(diff.changed),
      renamed: capList(diff.renamed),
    },
    directives: directives.slice(0, MAX_ENTRIES).map((directive) => ({
      ...directive,
      detail: sanitizeChangelogText(directive.detail),
    })),
    reasons: capList(reasons),
    deprecatedPaths,
  });

  if (input.schema_version === liveVersion && (pinnedHash === null || pinnedHash === liveHash)) {
    return finish('none', [], emptyDiff, [], []);
  }

  if (input.schema_version === liveVersion && pinnedHash !== null && pinnedHash !== liveHash) {
    reasons.push('Pinned schema_version matches live but openapi_sha256 differs.');
    return finish(
      'breaking',
      [],
      emptyDiff,
      [{ action: 'halt_and_review', detail: 'Unannounced OpenAPI contract change for the live schema version.' }],
      [],
    );
  }

  if (!known.has(input.schema_version) || compareSchemaVersions(input.schema_version, liveVersion) > 0) {
    reasons.push('Pinned schema_version is unknown or newer than live.');
    return finish(
      'breaking',
      [],
      emptyDiff,
      [{ action: 'halt_and_review', detail: 'Pinned schema version is unknown or newer than the live contract.' }],
      [],
    );
  }

  const ranged = releases.filter(
    (release) =>
      compareSchemaVersions(release.version, input.schema_version) > 0 &&
      compareSchemaVersions(release.version, liveVersion) <= 0,
  );

  const diff = { added: [] as string[], removed: [] as string[], changed: [] as string[], renamed: [] as string[] };
  const directives: SyncDirective[] = [];
  const deprecatedPaths: string[] = [];
  let breaking = false;
  let sawChange = false;

  for (const release of ranged) {
    if (release.breaking) {
      const relevant = release.changes.some((change) => changeTouchesUses(change, input.uses));
      if (!input.uses || input.uses.length === 0 || relevant || release.changes.length === 0) {
        breaking = true;
        reasons.push(`Release ${release.version} is marked breaking.`);
      }
    }
    for (const change of release.changes) {
      const touches = changeTouchesUses(change, input.uses);
      const kindClass = classifyKind(change.kind);
      if (change.kind === 'deprecated' && touches) deprecatedPaths.push(change.path);
      if (!touches) {
        if (kindClass !== 'breaking') sawChange = true;
        continue;
      }
      sawChange = true;
      const label = changeLabel(change);
      switch (change.kind) {
        case 'added':
        case 'added_optional_field':
        case 'added_endpoint':
        case 'added_enum_value':
        case 'docs':
        case 'deprecated':
          diff.added.push(label);
          break;
        case 'removed':
        case 'enum_value_removed':
          diff.removed.push(label);
          breaking = true;
          break;
        case 'rename_field':
          diff.renamed.push(label);
          breaking = true;
          directives.push({
            action: 'rename_field',
            path: change.path,
            method: change.method,
            field: change.field,
            detail: change.migration_hint,
          });
          break;
        case 'type_changed':
        case 'required_added':
        case 'constraint_tightened':
          diff.changed.push(label);
          breaking = true;
          break;
        default:
          diff.changed.push(label);
          breaking = true;
          reasons.push(`Unknown change kind ${change.kind} is treated as breaking.`);
          break;
      }
      if (kindClass === 'breaking') {
        directives.push({
          action: 'review_call_sites',
          path: change.path,
          method: change.method,
          field: change.field,
          detail: change.migration_hint,
        });
      }
    }
  }

  if (breaking) {
    directives.unshift({
      action: 'halt_and_review',
      detail: 'Breaking Polaris One schema drift requires a reviewed pull request.',
    });
    return finish('breaking', ranged, diff, directives, deprecatedPaths);
  }

  if (!sawChange && ranged.length === 0 && input.schema_version !== liveVersion) {
    reasons.push('Pinned schema_version differs from live with no recorded additive releases.');
    return finish(
      'breaking',
      ranged,
      diff,
      [{ action: 'halt_and_review', detail: 'Unable to classify the pinned-to-live range as additive.' }],
      deprecatedPaths,
    );
  }

  directives.push(
    { action: 'regenerate_types', detail: 'Regenerate .polaris-types.d.ts from the live OpenAPI document.' },
    { action: 'update_pin', detail: 'Update .polaris-schema.json to the live schema_version and openapi_sha256.' },
  );
  return finish('additive', ranged, diff, directives, deprecatedPaths);
}

export function driftForPin(pinnedSchemaVersion: string | null, previousSchemaVersion: string | null): DriftClass {
  const pin = pinnedSchemaVersion || previousSchemaVersion;
  if (!pin) return classifyDrift({ schema_version: POLARIS_SCHEMA_VERSION }).drift === 'none' ? 'none' : 'additive';
  return classifyDrift({ schema_version: pin }).drift;
}
