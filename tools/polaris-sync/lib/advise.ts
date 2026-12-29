import { PolarisSyncError } from './errors.ts';
import { decodeJson, defaultPoster, type FetchedResource } from './fetch.ts';
import { resolveRepoRoot } from './paths.ts';
import { fetchVerifiedRemote, type RemoteOptions } from './remote.ts';
import { sanitizeRemoteText } from './sanitize.ts';
import { scanRepo } from './scan.ts';
import { readSchemaPin } from './check.ts';
import { writeContained } from './sync.ts';
import { assertSafeBaseUrl, DEFAULT_BASE_URL, joinUrl } from './url.ts';

export type AdviseResult = {
  drift: string;
  advice_file: string;
  hits: number;
  gemini_configured: boolean;
  summary: string | null;
};

export async function runAdvise(
  options: RemoteOptions & {
    repoRoot: string;
    poster?: (url: string, body: string) => Promise<FetchedResource>;
    adviceFile?: string;
  },
): Promise<AdviseResult> {
  const root = resolveRepoRoot(options.repoRoot);
  const remote = await fetchVerifiedRemote(options);
  const pin = readSchemaPin(root);
  const scan = scanRepo(root);
  const schemaVersion = pin?.schema_version ?? remote.changelog.schema_version;

  const base = assertSafeBaseUrl(options.baseUrl ?? DEFAULT_BASE_URL, {
    allowTestInsecure: options.allowTestInsecure,
  });
  const poster = options.poster ?? defaultPoster;
  const response = await poster(
    joinUrl(base, '/api/v1/polaris/sync/advise'),
    JSON.stringify({
      schema_version: schemaVersion,
      ...(pin?.openapi_sha256 ? { openapi_sha256: pin.openapi_sha256 } : {}),
    }),
  );
  if (response.status !== 200) {
    throw new PolarisSyncError(`Sync advise failed with HTTP ${response.status}.`);
  }

  const parsed = decodeJson(response.bytes, 'Sync advise') as {
    classification?: { drift?: string; reasons?: string[] };
    gemini_advisory?: {
      configured?: boolean;
      model?: string;
      breaking_risk_probability?: number | null;
      summary?: string | null;
      migration_steps?: string[];
      breaking_risk_notes?: string[];
    };
  };

  const drift = parsed.classification?.drift ?? 'unknown';
  const advisory = parsed.gemini_advisory ?? {};
  const lines: string[] = [
    '# Polaris Sync Advisory',
    '',
    `- Drift: ${sanitizeRemoteText(drift, 32)}`,
    `- Live schema: ${sanitizeRemoteText(remote.changelog.schema_version, 40)}`,
    `- Scanned Polaris call sites: ${scan.hits.length}`,
    `- Gemini configured: ${advisory.configured ? `yes (${sanitizeRemoteText(String(advisory.model ?? ''), 48)})` : 'no (deterministic checks only)'}`,
    '',
  ];
  if (typeof advisory.breaking_risk_probability === 'number') {
    lines.push(`- Calibrated code-change probability: ${(advisory.breaking_risk_probability * 100).toFixed(1)}%`, '');
  }
  if (advisory.summary) {
    lines.push('## Summary', '', sanitizeRemoteText(advisory.summary, 600), '');
  }
  if (Array.isArray(advisory.migration_steps) && advisory.migration_steps.length > 0) {
    lines.push('## Migration steps', '');
    for (const step of advisory.migration_steps) {
      lines.push(`- ${sanitizeRemoteText(step, 300)}`);
    }
    lines.push('');
  }
  if (Array.isArray(advisory.breaking_risk_notes) && advisory.breaking_risk_notes.length > 0) {
    lines.push('## Breaking risk notes', '');
    for (const note of advisory.breaking_risk_notes) {
      lines.push(`- ${sanitizeRemoteText(note, 300)}`);
    }
    lines.push('');
  }

  const advicePath = writeContained(
    root,
    options.adviceFile ?? '.polaris-sync/advice.md',
    `${lines.join('\n')}\n`,
    'Sync advice file',
  );

  return {
    drift,
    advice_file: advicePath,
    hits: scan.hits.length,
    gemini_configured: advisory.configured === true,
    summary: advisory.summary ?? null,
  };
}
