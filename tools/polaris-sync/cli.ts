#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { runAdapt } from './lib/adapt.ts';
import { runAdvise } from './lib/advise.ts';
import { runCheck, formatCheckSummary } from './lib/check.ts';
import { classifyExitCode, runClassify } from './lib/classify.ts';
import { PolarisSyncError } from './lib/errors.ts';
import { containPath, resolveRepoRoot } from './lib/paths.ts';
import { startReceiver } from './lib/receiver.ts';
import { formatScanMarkdown, scanRepo } from './lib/scan.ts';
import { runSync } from './lib/sync.ts';
import { DEFAULT_BASE_URL } from './lib/url.ts';
import { readStdin, verifyWebhookSignature } from './lib/webhook-verify.ts';

type CliArgs = {
  command: string;
  repo: string;
  baseUrl: string;
  json: boolean;
  classify: boolean;
  out?: string;
  md?: string;
  typesOut?: string;
  testExec?: string;
  testArgs: string[];
  prTitleFile?: string;
  prBodyFile?: string;
};

function usage(): string {
  return [
    'Usage: polaris-sync <check|scan|sync|adapt|advise|webhook-verify|receive> [options]',
    '  --repo <path>           Repository root (default: cwd)',
    '  --base-url <https-url>  Polaris origin (default: https://www.ursadefi.com)',
    '  --json                  Write structured JSON to stdout',
    '  --classify              Classify drift via POST /sync/check without uses',
    '  --out <path>            Write command JSON inside the repo root',
    '  --md <path>             Write the scan Markdown report inside the repo root',
    '  --types-out <path>      Generated types path (sync only)',
    '  --test-exec <file>      Optional customer test executable (sync/adapt)',
    '  --test-arg <value>      Argument for --test-exec; repeatable',
    '  --pr-title-file <path>  PR title output path',
    '  --pr-body-file <path>   PR body output path',
  ].join('\n');
}

function parseArgs(argv: string[]): CliArgs {
  const command = argv[0] ?? '';
  const parsed: CliArgs = {
    command,
    repo: process.cwd(),
    baseUrl: DEFAULT_BASE_URL,
    json: false,
    classify: false,
    testArgs: [],
  };
  for (let i = 1; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = argv[i + 1];
    switch (flag) {
      case '--repo':
        if (!next) throw new PolarisSyncError('--repo requires a path.');
        parsed.repo = next;
        i += 1;
        break;
      case '--base-url':
        if (!next) throw new PolarisSyncError('--base-url requires a URL.');
        parsed.baseUrl = next;
        i += 1;
        break;
      case '--json':
        parsed.json = true;
        break;
      case '--classify':
        parsed.classify = true;
        break;
      case '--out':
        if (!next) throw new PolarisSyncError('--out requires a path.');
        parsed.out = next;
        i += 1;
        break;
      case '--md':
        if (!next) throw new PolarisSyncError('--md requires a path.');
        parsed.md = next;
        i += 1;
        break;
      case '--types-out':
        if (!next) throw new PolarisSyncError('--types-out requires a path.');
        parsed.typesOut = next;
        i += 1;
        break;
      case '--test-exec':
        if (!next) throw new PolarisSyncError('--test-exec requires an executable path.');
        parsed.testExec = next;
        i += 1;
        break;
      case '--test-arg':
        if (!next) throw new PolarisSyncError('--test-arg requires a value.');
        parsed.testArgs.push(next);
        i += 1;
        break;
      case '--pr-title-file':
        if (!next) throw new PolarisSyncError('--pr-title-file requires a path.');
        parsed.prTitleFile = next;
        i += 1;
        break;
      case '--pr-body-file':
        if (!next) throw new PolarisSyncError('--pr-body-file requires a path.');
        parsed.prBodyFile = next;
        i += 1;
        break;
      case '--help':
      case '-h':
        parsed.command = 'help';
        break;
      default:
        throw new PolarisSyncError(`Unknown argument: ${flag}`);
    }
  }
  return parsed;
}

export function writeRepoFile(repo: string, requested: string, contents: string, label: string): void {
  const root = resolveRepoRoot(repo);
  const target = containPath(root, requested, label);
  mkdirSync(dirname(target), { recursive: true });
  const again = containPath(root, requested, label);
  writeFileSync(again, contents, 'utf8');
}

async function main(argv: string[]): Promise<number> {
  const args = parseArgs(argv);
  if (!args.command || args.command === 'help') {
    process.stdout.write(`${usage()}\n`);
    return args.command === 'help' ? 0 : 1;
  }

  switch (args.command) {
    case 'check': {
      if (args.classify) {
        const result = await runClassify({ repoRoot: args.repo, baseUrl: args.baseUrl });
        const payload = `${JSON.stringify(result, null, 2)}\n`;
        if (args.out) writeRepoFile(args.repo, args.out, payload, 'Check output');
        process.stdout.write(args.json ? payload : `${result.drift}\n`);
        return classifyExitCode(result.drift);
      }
      const result = await runCheck({ repoRoot: args.repo, baseUrl: args.baseUrl });
      const payload = `${JSON.stringify(result, null, 2)}\n`;
      if (args.out) writeRepoFile(args.repo, args.out, payload, 'Check output');
      process.stdout.write(args.json ? payload : `${formatCheckSummary(result)}\n`);
      return result.status === 'unchanged' ? 0 : 2;
    }
    case 'scan': {
      const report = scanRepo(args.repo);
      const payload = `${JSON.stringify(report, null, 2)}\n`;
      if (args.out) writeRepoFile(args.repo, args.out, payload, 'Scan JSON');
      if (args.md) writeRepoFile(args.repo, args.md, formatScanMarkdown(report), 'Scan Markdown');
      process.stdout.write(args.json ? payload : formatScanMarkdown(report));
      return 0;
    }
    case 'sync': {
      const result = await runSync({
        repoRoot: args.repo,
        baseUrl: args.baseUrl,
        typesOut: args.typesOut,
        testExec: args.testExec,
        testArgs: args.testArgs,
        prTitleFile: args.prTitleFile,
        prBodyFile: args.prBodyFile,
      });
      const payload = `${JSON.stringify(
        {
          schema_version: result.schema_version,
          openapi_sha256: result.openapi_sha256,
          types_out: result.types_out,
          pin_path: result.pin_path,
          pr_title_file: result.pr_title_file,
          pr_body_file: result.pr_body_file,
          replacements: result.replacements,
          hits: result.scan.hits.length,
        },
        null,
        2,
      )}\n`;
      if (args.out) writeRepoFile(args.repo, args.out, payload, 'Sync output');
      process.stdout.write(args.json ? payload : `Updated Polaris schema pin to ${result.schema_version}.\n`);
      return 0;
    }
    case 'adapt': {
      const result = await runAdapt({
        repoRoot: args.repo,
        baseUrl: args.baseUrl,
        testExec: args.testExec,
        testArgs: args.testArgs,
        prTitleFile: args.prTitleFile,
        prBodyFile: args.prBodyFile,
      });
      const payload = `${JSON.stringify(result, null, 2)}\n`;
      if (args.out) writeRepoFile(args.repo, args.out, payload, 'Adapt output');
      process.stdout.write(args.json ? payload : `${result.drift}\n`);
      return result.exitCode;
    }
    case 'advise': {
      const result = await runAdvise({
        repoRoot: args.repo,
        baseUrl: args.baseUrl,
        adviceFile: args.md,
      });
      const payload = `${JSON.stringify(result, null, 2)}\n`;
      if (args.out) writeRepoFile(args.repo, args.out, payload, 'Advise output');
      process.stdout.write(args.json ? payload : `${result.summary ?? `Wrote ${result.advice_file}`}\n`);
      return 0;
    }
    case 'webhook-verify': {
      const secret = process.env.POLARIS_SYNC_WEBHOOK_SECRET?.trim();
      if (!secret) throw new PolarisSyncError('POLARIS_SYNC_WEBHOOK_SECRET is required.');
      const rawBody = await readStdin();
      const verified = verifyWebhookSignature({
        rawBody,
        headers: {
          get(name: string) {
            const key = name.toLowerCase();
            if (key === 'x-polaris-webhook-id') return process.env.POLARIS_SYNC_WEBHOOK_ID ?? null;
            if (key === 'x-polaris-webhook-timestamp') return process.env.POLARIS_SYNC_WEBHOOK_TIMESTAMP ?? null;
            if (key === 'x-polaris-webhook-signature') return process.env.POLARIS_SYNC_WEBHOOK_SIGNATURE ?? null;
            return null;
          },
        },
        secret,
        previousSecret: process.env.POLARIS_SYNC_WEBHOOK_PREVIOUS_SECRET?.trim() || null,
      });
      process.stdout.write(`${JSON.stringify(verified)}\n`);
      return 0;
    }
    case 'receive': {
      startReceiver();
      return 0;
    }
    default:
      throw new PolarisSyncError(`Unknown command: ${args.command}\n${usage()}`);
  }
}

const invoked = process.argv[1] ? resolve(process.argv[1]) : '';
if (invoked.endsWith('cli.ts') || invoked.endsWith('cli.mjs') || invoked.endsWith('polaris-sync')) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'polaris-sync failed.';
      process.stderr.write(`${message}\n`);
      process.exitCode = error instanceof PolarisSyncError ? error.exitCode : 1;
    });
}

export { main };
