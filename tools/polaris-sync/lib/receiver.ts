import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PolarisSyncError } from './errors.ts';
import { verifyWebhookSignature } from './webhook-verify.ts';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export type ProcessedStore = {
  has(id: string): boolean;
  add(id: string): void;
};

type StoredId = { id: string; at: number };

function prune(entries: StoredId[], now: number): StoredId[] {
  return entries.filter((entry) => now - entry.at <= SEVEN_DAYS_MS);
}

export function createMemoryStore(nowProvider: number | (() => number) = () => Date.now()): ProcessedStore & { snapshot(): StoredId[] } {
  const getNow = typeof nowProvider === 'function' ? nowProvider : () => nowProvider;
  let entries: StoredId[] = [];
  return {
    has(id: string) {
      entries = prune(entries, getNow());
      return entries.some((entry) => entry.id === id);
    },
    add(id: string) {
      const now = getNow();
      entries = prune(entries, now);
      if (!entries.some((entry) => entry.id === id)) entries.push({ id, at: now });
    },
    snapshot() {
      return [...entries];
    },
  };
}

export function createFileStore(path: string): ProcessedStore {
  mkdirSync(dirname(path), { recursive: true });
  if (!existsSync(path)) writeFileSync(path, '', { mode: 0o600 });
  try {
    chmodSync(path, 0o600);
    appendFileSync(path, '');
  } catch {
    throw new PolarisSyncError('POLARIS_SYNC_RECEIVER_STATE_PATH is set but unwritable.');
  }

  const load = (): StoredId[] => {
    const now = Date.now();
    const lines = readFileSync(path, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const entries: StoredId[] = [];
    for (const line of lines) {
      try {
        const parsed = JSON.parse(line) as StoredId;
        if (typeof parsed.id === 'string' && typeof parsed.at === 'number') entries.push(parsed);
      } catch {
        // Ignore malformed lines; they cannot authorize a skip.
      }
    }
    return prune(entries, now);
  };

  let entries = load();
  writeFileSync(path, entries.map((entry) => JSON.stringify(entry)).join('\n') + (entries.length ? '\n' : ''), { mode: 0o600 });

  return {
    has(id: string) {
      entries = prune(entries, Date.now());
      return entries.some((entry) => entry.id === id);
    },
    add(id: string) {
      entries = prune(entries, Date.now());
      if (entries.some((entry) => entry.id === id)) return;
      const entry = { id, at: Date.now() };
      entries.push(entry);
      appendFileSync(path, `${JSON.stringify(entry)}\n`);
    },
  };
}

export function defaultReceiverStore(): ProcessedStore {
  const path = process.env.POLARIS_SYNC_RECEIVER_STATE_PATH?.trim();
  if (!path) return createMemoryStore();
  return createFileStore(path);
}

async function readBody(req: IncomingMessage, cap = 64 * 1024): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > cap) throw new PolarisSyncError('Webhook body exceeds the size cap.');
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export type ReceiveHandler = (payload: { deliveryId: string; rawBody: string }) => Promise<void> | void;

export function defaultAdaptHandler(options?: { repoRoot?: string; baseUrl?: string }): ReceiveHandler {
  const cliPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'cli.ts');
  return () =>
    new Promise<void>((resolve, reject) => {
      const args = ['--experimental-strip-types', cliPath, 'adapt'];
      if (options?.repoRoot) args.push('--repo', options.repoRoot);
      if (options?.baseUrl) args.push('--base-url', options.baseUrl);
      const child = spawn(process.execPath, args, {
        stdio: 'inherit',
        shell: false,
      });
      child.on('error', () => reject(new PolarisSyncError('adapt failed to start.')));
      child.on('close', (code) => {
        if (code === 0 || code === 3) resolve();
        else reject(new PolarisSyncError('adapt failed.'));
      });
    });
}

export async function handleReceiveRequest(args: {
  req: IncomingMessage;
  res: ServerResponse;
  store: ProcessedStore;
  secret: string;
  previousSecret?: string | null;
  onVerified: ReceiveHandler;
}): Promise<void> {
  const rawBody = await readBody(args.req);
  let verified;
  try {
    verified = verifyWebhookSignature({
      rawBody,
      headers: {
        get: (name: string) => {
          const value = args.req.headers[name.toLowerCase()];
          return Array.isArray(value) ? value[0] ?? null : value ?? null;
        },
      },
      secret: args.secret,
      previousSecret: args.previousSecret,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unauthorized';
    const status = /timestamp/i.test(message) ? 400 : 401;
    args.res.writeHead(status, { 'Content-Type': 'application/json' });
    args.res.end(JSON.stringify({ error: status === 400 ? 'stale_timestamp' : 'invalid_signature' }));
    return;
  }

  if (args.store.has(verified.delivery_id)) {
    args.res.writeHead(200, { 'Content-Type': 'application/json' });
    args.res.end(JSON.stringify({ ok: true, duplicate: true }));
    return;
  }

  try {
    await args.onVerified({ deliveryId: verified.delivery_id, rawBody });
    args.store.add(verified.delivery_id);
    args.res.writeHead(200, { 'Content-Type': 'application/json' });
    args.res.end(JSON.stringify({ ok: true }));
  } catch {
    args.res.writeHead(500, { 'Content-Type': 'application/json' });
    args.res.end(JSON.stringify({ error: 'handler_failed' }));
  }
}

export function startReceiver(options?: {
  port?: number;
  repoRoot?: string;
  baseUrl?: string;
  store?: ProcessedStore;
  onVerified?: ReceiveHandler;
}): ReturnType<typeof createServer> {
  const secret = process.env.POLARIS_SYNC_WEBHOOK_SECRET?.trim();
  if (!secret) throw new PolarisSyncError('POLARIS_SYNC_WEBHOOK_SECRET is required.');
  const previousSecret = process.env.POLARIS_SYNC_WEBHOOK_PREVIOUS_SECRET?.trim() || null;
  const store = options?.store ?? defaultReceiverStore();
  const onVerified = options?.onVerified ?? defaultAdaptHandler({ repoRoot: options?.repoRoot, baseUrl: options?.baseUrl });
  const port = options?.port ?? Number(process.env.PORT || '8787');

  const server = createServer((req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'method_not_allowed' }));
      return;
    }
    handleReceiveRequest({ req, res, store, secret, previousSecret, onVerified }).catch(() => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'handler_failed' }));
      }
    });
  });
  server.listen(port);
  return server;
}
