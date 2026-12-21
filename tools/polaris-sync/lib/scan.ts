import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, extname, join, relative } from 'node:path';
import { isInsideRoot, resolveRepoRoot } from './paths.ts';
import { sanitizeRemoteText } from './sanitize.ts';

export const MAX_SCAN_FILE_BYTES = 1_000_000;

const IGNORED_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'out', 'coverage']);
const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.pdf',
  '.zip',
  '.gz',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.mp4',
  '.mp3',
  '.wasm',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
]);

const ENDPOINT_RE = /\/api\/v1\/polaris\/[A-Za-z0-9_./-]*/g;
const MCP_TOOLS = ['polaris_verify_invoice', 'polaris_consume_receipt', 'polaris_get_policy_summary'] as const;
const FIELD_SYMBOLS = [
  'policy_id',
  'verdict',
  'receipt_jti',
  'X-Polaris-Schema-Version',
  'X-Polaris-OpenAPI-Hash',
  'policy_hash',
  'invoice_hash',
  'jti',
] as const;

export type ScanHit = {
  file: string;
  line: number;
  symbol: string;
  kind: 'endpoint' | 'mcp_tool' | 'field';
  migration_hint: string;
};

export type ScanReport = {
  files_scanned: number;
  hits: ScanHit[];
};

function shouldIgnoreDir(name: string): boolean {
  return IGNORED_DIRS.has(name);
}

function shouldIgnoreFile(name: string): boolean {
  if (name === '.env' || name.startsWith('.env.')) return true;
  const ext = extname(name).toLowerCase();
  return ext === '.pem' || ext === '.key' || ext === '.p12' || ext === '.pfx';
}

function isBinary(bytes: Buffer, filePath: string): boolean {
  if (BINARY_EXTENSIONS.has(extname(filePath).toLowerCase())) return true;
  const sample = bytes.subarray(0, Math.min(bytes.length, 8000));
  return sample.includes(0);
}

function hintFor(kind: ScanHit['kind'], symbol: string): string {
  switch (kind) {
    case 'endpoint':
      return `Review the ${symbol} call site against the current Polaris changelog before changing request or response handling.`;
    case 'mcp_tool':
      return `Confirm MCP tool ${symbol} arguments and result fields against the current Polaris schema.`;
    case 'field':
      return `Check whether ${symbol} is still present and typed the same way in the current Polaris schema.`;
    default: {
      const neverKind: never = kind;
      return neverKind;
    }
  }
}

function collectHits(file: string, text: string): ScanHit[] {
  const hits: ScanHit[] = [];
  const lines = text.split(/\n/);
  lines.forEach((line, index) => {
    const lineNo = index + 1;
    const endpoints = line.match(ENDPOINT_RE) ?? [];
    for (const symbol of endpoints) {
      hits.push({ file, line: lineNo, symbol, kind: 'endpoint', migration_hint: hintFor('endpoint', symbol) });
    }
    for (const tool of MCP_TOOLS) {
      if (line.includes(tool)) {
        hits.push({ file, line: lineNo, symbol: tool, kind: 'mcp_tool', migration_hint: hintFor('mcp_tool', tool) });
      }
    }
    for (const field of FIELD_SYMBOLS) {
      if (line.includes(field)) {
        hits.push({ file, line: lineNo, symbol: field, kind: 'field', migration_hint: hintFor('field', field) });
      }
    }
  });
  return hits;
}

function walk(root: string, dir: string, hits: ScanHit[], stats: { files: number }, visited: Set<string>): void {
  let realDir: string;
  try {
    realDir = realpathSync(dir);
  } catch {
    return;
  }
  if (visited.has(realDir)) return;
  visited.add(realDir);

  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = join(dir, entry.name);
    let stat;
    try {
      stat = lstatSync(full);
    } catch {
      continue;
    }

    if (stat.isSymbolicLink()) {
      let target: string;
      try {
        target = realpathSync(full);
      } catch {
        continue;
      }
      if (!isInsideRoot(root, target)) continue;
      try {
        stat = lstatSync(target);
      } catch {
        continue;
      }
      if (stat.isDirectory()) {
        if (!shouldIgnoreDir(entry.name) && !shouldIgnoreDir(basename(target))) walk(root, target, hits, stats, visited);
        continue;
      }
    }

    if (stat.isDirectory()) {
      if (!shouldIgnoreDir(entry.name)) walk(root, full, hits, stats, visited);
      continue;
    }
    if (!stat.isFile()) continue;
    if (shouldIgnoreFile(entry.name)) continue;
    if (stat.size > MAX_SCAN_FILE_BYTES) continue;

    let bytes: Buffer;
    try {
      bytes = readFileSync(full);
    } catch {
      continue;
    }
    if (isBinary(bytes, full)) continue;

    stats.files += 1;
    const rel = relative(root, full).split('\\').join('/');
    hits.push(...collectHits(rel, bytes.toString('utf8')));
  }
}

export function scanRepo(repoRoot: string): ScanReport {
  const root = resolveRepoRoot(repoRoot);
  const hits: ScanHit[] = [];
  const stats = { files: 0 };
  walk(root, root, hits, stats, new Set<string>());
  hits.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.symbol.localeCompare(b.symbol));
  return { files_scanned: stats.files, hits };
}

export function formatScanMarkdown(report: ScanReport): string {
  const lines = [
    '# Polaris One call-site scan',
    '',
    `Files scanned: ${report.files_scanned}`,
    `Matches: ${report.hits.length}`,
    '',
  ];
  if (report.hits.length === 0) {
    lines.push('No Polaris One call sites were found.');
    return `${lines.join('\n')}\n`;
  }
  lines.push('| File | Line | Kind | Symbol | Migration hint |');
  lines.push('| --- | ---: | --- | --- | --- |');
  for (const hit of report.hits) {
    lines.push(
      `| ${sanitizeRemoteText(hit.file, 200)} | ${hit.line} | ${hit.kind} | ${sanitizeRemoteText(hit.symbol, 120)} | ${sanitizeRemoteText(hit.migration_hint, 240)} |`,
    );
  }
  return `${lines.join('\n')}\n`;
}
