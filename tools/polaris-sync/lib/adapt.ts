import { PolarisSyncError } from './errors.ts';
import { runClassify, type ClassifyResult, type Poster } from './classify.ts';
import { fetchVerifiedRemote, type RemoteOptions } from './remote.ts';
import { sanitizeRemoteText } from './sanitize.ts';
import { scanRepo } from './scan.ts';
import { buildPrTitle, runSync, writeContained } from './sync.ts';
import { resolveRepoRoot } from './paths.ts';

export type AdaptResult = {
  drift: ClassifyResult['drift'];
  changed: string[];
  exitCode: number;
};

function directiveLines(result: ClassifyResult): string[] {
  const lines: string[] = ['## Directives', ''];
  if (result.directives.length === 0) {
    lines.push('No adaptation directives were published.');
    return lines;
  }
  for (const directive of result.directives.slice(0, 50)) {
    const action = typeof directive.action === 'string' ? sanitizeRemoteText(directive.action, 40) : 'unknown';
    const detail = typeof directive.detail === 'string' ? sanitizeRemoteText(directive.detail, 500) : '';
    lines.push(`- ${action}: ${detail}`);
  }
  return lines;
}

export function buildAdaptPrBody(result: ClassifyResult): string {
  const lines = [
    '## Polaris One schema adaptation',
    '',
    `drift: ${result.drift}`,
    `pinned: ${sanitizeRemoteText(result.pinned.schema_version, 40)}`,
    `live: ${sanitizeRemoteText(result.live.schema_version, 40)}`,
    '',
    'Changelog text below is sanitized and length-capped. polaris-sync does not merge this pull request.',
    '',
  ];
  for (const release of result.releases) {
    lines.push(`- ${sanitizeRemoteText(release.version, 40)}: ${sanitizeRemoteText(release.summary, 500)}`);
  }
  lines.push('');
  lines.push(...directiveLines(result));
  lines.push('');
  if (result.reasons.length > 0) {
    lines.push('## Reasons');
    lines.push('');
    for (const reason of result.reasons) lines.push(`- ${sanitizeRemoteText(reason, 500)}`);
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

export async function runAdapt(
  options: RemoteOptions & {
    repoRoot: string;
    poster?: Poster;
    testExec?: string;
    testArgs?: string[];
    prTitleFile?: string;
    prBodyFile?: string;
  },
): Promise<AdaptResult> {
  const classified = await runClassify(options);
  const root = resolveRepoRoot(options.repoRoot);

  switch (classified.drift) {
    case 'none':
      return { drift: 'none', changed: [], exitCode: 0 };
    case 'additive': {
      const synced = await runSync({
        repoRoot: options.repoRoot,
        baseUrl: options.baseUrl,
        fetcher: options.fetcher,
        allowTestInsecure: options.allowTestInsecure,
        testExec: options.testExec,
        testArgs: options.testArgs,
        prTitleFile: options.prTitleFile,
        prBodyFile: options.prBodyFile,
      });
      const verified = await runClassify(options);
      if (verified.drift !== 'none') {
        throw new PolarisSyncError('Live check after additive adaptation did not return none.');
      }
      return {
        drift: 'additive',
        changed: [synced.pin_path, synced.types_out, synced.pr_title_file, synced.pr_body_file],
        exitCode: 0,
      };
    }
    case 'breaking': {
      const remote = await fetchVerifiedRemote(options);
      const scan = scanRepo(root);
      const body = `${buildAdaptPrBody(classified)}\nCall sites were left unchanged except for mapped rename_field replacements already handled by sync.\n`;
      const titleFile = options.prTitleFile ?? '.polaris-sync/pr-title.txt';
      const bodyFile = options.prBodyFile ?? '.polaris-sync/pr-body.md';
      writeContained(root, titleFile, `${buildPrTitle(remote.changelog.schema_version)}\n`, 'PR title file');
      writeContained(root, bodyFile, body, 'PR body file');
      void scan;
      return { drift: 'breaking', changed: [titleFile, bodyFile], exitCode: 3 };
    }
    default: {
      const neverDrift: never = classified.drift;
      return neverDrift;
    }
  }
}
