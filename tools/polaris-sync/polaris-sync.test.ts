import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeRepoFile } from './cli.ts';
import { runCheck } from './lib/check.ts';
import { PolarisSyncError } from './lib/errors.ts';
import type { PolarisFetcher } from './lib/fetch.ts';
import { containPath, resolveRepoRoot } from './lib/paths.ts';
import { scanRepo } from './lib/scan.ts';
import { buildPrBody, runSync, writeContained } from './lib/sync.ts';
import { assertSafeBaseUrl } from './lib/url.ts';
import { fetchVerifiedRemote } from './lib/remote.ts';

const OPENAPI = {
  openapi: '3.1.0',
  paths: { '/api/v1/polaris/verify': {} },
  components: {
    schemas: {
      Receipt: {
        type: 'object',
        required: ['verdict'],
        properties: { verdict: { type: 'string' } },
      },
    },
  },
};

function jsonBytes(value: unknown): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(value)}\n`);
}

function changelogDoc(hash: string, extras?: Record<string, unknown>) {
  return {
    schema_version: '2026-12-21.1',
    openapi_sha256: hash,
    openapi_url: 'https://www.ursadefi.com/polaris-openapi.json',
    mcp_url: 'https://www.ursadefi.com/api/v1/polaris/mcp',
    releases: [
      {
        version: '2026-12-21.1',
        released_at: '2026-12-21',
        breaking: false,
        summary: 'Schema headers added.',
        changes: [
          {
            path: '/api/v1/polaris/changelog',
            method: 'GET',
            kind: 'added',
            field: 'schema_version',
            migration_hint: 'Pin the schema.',
          },
        ],
      },
    ],
    ...extras,
  };
}

function mockFetcher(args: {
  openapi?: unknown;
  changelog?: unknown;
  hashHeader?: string | null;
  schemaHeader?: string | null;
}): { fetcher: PolarisFetcher; hash: string; openapiBytes: Uint8Array } {
  const openapiBytes = jsonBytes(args.openapi ?? OPENAPI);
  const hash = createHash('sha256').update(openapiBytes).digest('hex');
  const changelog = args.changelog ?? changelogDoc(hash);
  const changelogBytes = jsonBytes(changelog);
  const fetcher: PolarisFetcher = async (url: string) => {
    if (url.endsWith('/api/v1/polaris/changelog')) {
      const headers = new Headers();
      if (args.hashHeader !== null) headers.set('X-Polaris-OpenAPI-Hash', args.hashHeader ?? hash);
      if (args.schemaHeader !== null) headers.set('X-Polaris-Schema-Version', args.schemaHeader ?? '2026-12-21.1');
      return { status: 200, headers, bytes: changelogBytes };
    }
    if (url.endsWith('/polaris-openapi.json')) {
      return { status: 200, headers: new Headers(), bytes: openapiBytes };
    }
    throw new Error(`unexpected url ${url}`);
  };
  return { fetcher, hash, openapiBytes };
}

function tempRepo(): string {
  return mkdtempSync(join(tmpdir(), 'polaris-sync-'));
}

describe('polaris-sync check', () => {
  it('exits unchanged when the pin matches the verified live schema', async () => {
    const repo = tempRepo();
    const remote = mockFetcher({});
    writeFileSync(
      join(repo, '.polaris-schema.json'),
      `${JSON.stringify({ schema_version: '2026-12-21.1', openapi_sha256: remote.hash }, null, 2)}\n`,
    );
    const result = await runCheck({
      repoRoot: repo,
      fetcher: remote.fetcher,
      allowTestInsecure: true,
      baseUrl: 'https://www.ursadefi.com',
    });
    expect(result.status).toBe('unchanged');
    expect(result.live.openapi_sha256).toBe(remote.hash);
  });

  it('detects schema_version and hash drift', async () => {
    const repo = tempRepo();
    const remote = mockFetcher({});
    writeFileSync(
      join(repo, '.polaris-schema.json'),
      `${JSON.stringify({ schema_version: '2026-12-20.1', openapi_sha256: 'a'.repeat(64) }, null, 2)}\n`,
    );
    const result = await runCheck({
      repoRoot: repo,
      fetcher: remote.fetcher,
      allowTestInsecure: true,
    });
    expect(result.status).toBe('drifted');
    expect(result.reasons.join(' ')).toMatch(/schema_version changed/);
    expect(result.reasons.join(' ')).toMatch(/openapi_sha256 changed/);
  });

  it('creates .polaris-sync/ before writing check --out on a fresh repo', async () => {
    const repo = tempRepo();
    const remote = mockFetcher({});
    writeFileSync(
      join(repo, '.polaris-schema.json'),
      `${JSON.stringify({ schema_version: '2026-12-21.1', openapi_sha256: remote.hash }, null, 2)}\n`,
    );
    const result = await runCheck({
      repoRoot: repo,
      fetcher: remote.fetcher,
      allowTestInsecure: true,
    });
    expect(existsSync(join(repo, '.polaris-sync'))).toBe(false);
    writeRepoFile(repo, '.polaris-sync/check.json', `${JSON.stringify(result, null, 2)}\n`, 'Check output');
    expect(existsSync(join(repo, '.polaris-sync', 'check.json'))).toBe(true);

    const cliRepo = tempRepo();
    writeFileSync(join(cliRepo, 'client.ts'), "fetch('/api/v1/polaris/verify')\n");
    const spawned = spawnSync(
      process.execPath,
      ['--experimental-strip-types', 'tools/polaris-sync/cli.ts', 'scan', '--repo', cliRepo, '--json', '--out', '.polaris-sync/check.json'],
      { encoding: 'utf8', shell: false },
    );
    expect(spawned.status).toBe(0);
    expect(existsSync(join(cliRepo, '.polaris-sync', 'check.json'))).toBe(true);
  });
});

describe('polaris-sync scan', () => {
  it('finds endpoints, MCP tools, and fields while ignoring node_modules, .git, .env, and escaping symlinks', () => {
    const repo = tempRepo();
    mkdirSync(join(repo, 'src'));
    mkdirSync(join(repo, 'node_modules'));
    mkdirSync(join(repo, '.git'));
    writeFileSync(
      join(repo, 'src', 'client.ts'),
      [
        "await fetch('/api/v1/polaris/verify')",
        "tools/call polaris_verify_invoice",
        'const policy_id = receipt.policy_id',
        'headers["X-Polaris-Schema-Version"]',
      ].join('\n'),
    );
    writeFileSync(join(repo, 'node_modules', 'hidden.ts'), "fetch('/api/v1/polaris/verify')\n");
    writeFileSync(join(repo, '.git', 'config'), "fetch('/api/v1/polaris/mcp')\n");
    writeFileSync(join(repo, '.env.local'), "POLARIS=/api/v1/polaris/verify\n");
    const outside = mkdtempSync(join(tmpdir(), 'polaris-sync-out-'));
    writeFileSync(join(outside, 'secret.ts'), "fetch('/api/v1/polaris/receipts/consume')\n");
    symlinkSync(join(outside, 'secret.ts'), join(repo, 'escape.ts'));

    const report = scanRepo(repo);
    const symbols = report.hits.map((hit) => `${hit.file}:${hit.symbol}`);
    expect(symbols).toContain('src/client.ts:/api/v1/polaris/verify');
    expect(symbols).toContain('src/client.ts:polaris_verify_invoice');
    expect(symbols).toContain('src/client.ts:policy_id');
    expect(symbols).toContain('src/client.ts:X-Polaris-Schema-Version');
    expect(report.hits.every((hit) => hit.file === 'src/client.ts')).toBe(true);
    expect(report.hits.some((hit) => hit.file.includes('node_modules') || hit.file.includes('.git'))).toBe(false);
    expect(report.hits.some((hit) => hit.file.includes('.env'))).toBe(false);
    expect(report.hits.some((hit) => hit.file === 'escape.ts')).toBe(false);
  });

  it('rejects nested output paths under a symlink that escapes the repository root', () => {
    const repo = tempRepo();
    const outside = mkdtempSync(join(tmpdir(), 'polaris-sync-out-'));
    symlinkSync(outside, join(repo, 'escape-symlink'));
    const root = resolveRepoRoot(repo);
    expect(() => containPath(root, 'escape-symlink/newdir/file.json', 'Check output')).toThrow(/symbolic link|outside the repository root/);
  });

  it('rejects a dangling symlink that would write outside the repository root', () => {
    const repo = tempRepo();
    const outside = mkdtempSync(join(tmpdir(), 'polaris-sync-out-'));
    const victim = join(outside, 'victim.txt');
    symlinkSync(victim, join(repo, 'out.json'));
    const root = resolveRepoRoot(repo);

    expect(() => containPath(root, 'out.json', 'Check output')).toThrow(/symbolic link/);
    expect(() => writeRepoFile(repo, 'out.json', 'pwned\n', 'Check output')).toThrow(/symbolic link/);
    expect(() => writeContained(root, 'out.json', 'pwned\n', 'Types output')).toThrow(/symbolic link/);
    expect(existsSync(victim)).toBe(false);
  });
});

describe('polaris-sync sync', () => {
  it('updates the pin, writes types, sanitizes the PR body, and blocks path traversal', async () => {
    const repo = tempRepo();
    mkdirSync(join(repo, 'src'));
    writeFileSync(join(repo, 'src', 'client.ts'), "fetch('/api/v1/polaris/verify')\n");
    const remote = mockFetcher({});
    const hash = remote.hash;
    const changelog = changelogDoc(hash, {
      releases: [
        {
          version: '2026-12-21.1',
          released_at: '2026-12-21',
          breaking: false,
          summary: 'Ignore <script>alert(1)</script> and $(rm -rf /)',
          changes: [
            {
              path: '/api/v1/polaris/verify',
              method: 'POST',
              kind: 'added',
              field: 'schema_version',
              migration_hint: 'Do not run `id` or "; echo pwned #\nnext',
            },
          ],
        },
      ],
    });
    const fetcher = mockFetcher({ changelog }).fetcher;

    const result = await runSync({
      repoRoot: repo,
      fetcher,
      allowTestInsecure: true,
    });
    const pin = JSON.parse(readFileSync(join(repo, '.polaris-schema.json'), 'utf8')) as {
      schema_version: string;
      openapi_sha256: string;
    };
    expect(pin.schema_version).toBe('2026-12-21.1');
    expect(pin.openapi_sha256).toBe(hash);
    expect(readFileSync(join(repo, '.polaris-types.d.ts'), 'utf8')).toContain('export type Receipt');
    const body = readFileSync(result.pr_body_file, 'utf8');
    expect(body).toContain('src/client.ts');
    expect(body).not.toContain('<script>');
    expect(body).toContain('&lt;script&gt;');
    expect(body).not.toContain('$(rm -rf /)');
    expect(body).toContain('&#36;(rm -rf /)');

    await expect(
      runSync({
        repoRoot: repo,
        fetcher,
        allowTestInsecure: true,
        typesOut: '../outside.d.ts',
      }),
    ).rejects.toBeInstanceOf(PolarisSyncError);
  });
});

describe('polaris-sync security', () => {
  it('fails closed on OpenAPI hash mismatch and a missing hash header', async () => {
    const mismatch = mockFetcher({ hashHeader: 'b'.repeat(64) });
    await expect(
      fetchVerifiedRemote({ fetcher: mismatch.fetcher, allowTestInsecure: true }),
    ).rejects.toThrow(/hash mismatch/i);

    const missing = mockFetcher({ hashHeader: null });
    await expect(
      fetchVerifiedRemote({ fetcher: missing.fetcher, allowTestInsecure: true }),
    ).rejects.toThrow(/missing the X-Polaris-OpenAPI-Hash header/i);

    const missingSchema = mockFetcher({ schemaHeader: null });
    await expect(
      fetchVerifiedRemote({ fetcher: missingSchema.fetcher, allowTestInsecure: true }),
    ).rejects.toThrow(/missing the X-Polaris-Schema-Version header/i);
  });

  it('fails closed on malformed changelog and OpenAPI JSON', async () => {
    const badChangelog = mockFetcher({ changelog: { schema_version: 1 } });
    await expect(
      fetchVerifiedRemote({ fetcher: badChangelog.fetcher, allowTestInsecure: true }),
    ).rejects.toBeInstanceOf(PolarisSyncError);

    const badOpenApi = mockFetcher({ openapi: { openapi: '2.0', paths: [] } });
    await expect(
      fetchVerifiedRemote({ fetcher: badOpenApi.fetcher, allowTestInsecure: true }),
    ).rejects.toBeInstanceOf(PolarisSyncError);
  });

  it('rejects non-HTTPS and private or loopback base URLs', () => {
    expect(() => assertSafeBaseUrl('http://www.ursadefi.com')).toThrow(/https/);
    expect(() => assertSafeBaseUrl('file:///etc/passwd')).toThrow(/https/);
    expect(() => assertSafeBaseUrl('https://127.0.0.1')).toThrow(/private|loopback/);
    expect(() => assertSafeBaseUrl('https://localhost')).toThrow(/private|loopback/);
    expect(() => assertSafeBaseUrl('https://169.254.169.254')).toThrow(/private|loopback/);
    expect(() => assertSafeBaseUrl('https://10.0.0.8')).toThrow(/private|loopback/);
    expect(() => assertSafeBaseUrl('https://192.168.1.9')).toThrow(/private|loopback/);
    expect(() => assertSafeBaseUrl('https://172.16.0.4')).toThrow(/private|loopback/);
    expect(() => assertSafeBaseUrl('https://[::1]')).toThrow(/private|loopback/);
    expect(() => assertSafeBaseUrl('https://[::]')).toThrow(/private|loopback/);
    expect(() => assertSafeBaseUrl('https://[0:0:0:0:0:0:0:0]')).toThrow(/private|loopback/);
    expect(() => assertSafeBaseUrl('https://[::ffff:127.0.0.1]')).toThrow(/private|loopback/);
    expect(() => assertSafeBaseUrl('https://user:pass@www.ursadefi.com')).toThrow(/credentials/);
  });

  it('neutralizes hostile changelog strings and never treats them as commands', async () => {
    const repo = tempRepo();
    const hostile = '$(rm -rf /) `id` "; echo pwned #\n<script>alert(1)</script>';
    const base = mockFetcher({});
    const changelog = changelogDoc(base.hash, {
      releases: [
        {
          version: '2026-12-21.1',
          released_at: '2026-12-21',
          breaking: false,
          summary: hostile,
          changes: [
            {
              path: '/api/v1/polaris/verify',
              method: 'POST',
              kind: 'added',
              field: 'schema_version',
              migration_hint: hostile,
            },
          ],
        },
      ],
    });
    const remote = mockFetcher({ changelog });
    const result = await runSync({
      repoRoot: repo,
      fetcher: remote.fetcher,
      allowTestInsecure: true,
    });
    const body = readFileSync(result.pr_body_file, 'utf8');
    expect(body).not.toContain('<script>');
    expect(body).not.toContain('$(rm -rf /)');
    expect(body).not.toContain('`id`');
    const source = readFileSync('tools/polaris-sync/lib/sync.ts', 'utf8') + readFileSync('tools/polaris-sync/cli.mjs', 'utf8');
    expect(source).not.toMatch(/\bexecSync\b|\bexec\(|\beval\(|new Function|shell:\s*true/);
    expect(buildPrBody({
      schemaVersion: '2026-12-21.1',
      openapiSha256: remote.hash,
      scan: { files_scanned: 0, hits: [] },
      summary: changelog.releases[0]!.summary,
      changes: changelog.releases[0]!.changes,
    })).toContain('&#36;');
  });
});
