export const SYNC_MAX_BODY_BYTES = 4096;

export function contentLengthExceedsCap(request: Request, cap = SYNC_MAX_BODY_BYTES): boolean {
  const raw = request.headers.get('content-length');
  if (!raw) return false;
  const length = Number(raw);
  return Number.isFinite(length) && length > cap;
}

export async function readSyncBodyText(
  request: Request,
): Promise<{ ok: true; text: string } | { ok: false; status: 413 }> {
  if (contentLengthExceedsCap(request)) return { ok: false, status: 413 };
  const text = await request.text();
  if (Buffer.byteLength(text, 'utf8') > SYNC_MAX_BODY_BYTES) return { ok: false, status: 413 };
  return { ok: true, text };
}

export function parseJsonObject(text: string): { ok: true; value: Record<string, unknown> } | { ok: false } {
  if (!text.trim()) return { ok: true, value: {} };
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false };
    return { ok: true, value: parsed as Record<string, unknown> };
  } catch {
    return { ok: false };
  }
}

export function unknownField(body: Record<string, unknown>, allowed: readonly string[]): string | null {
  for (const key of Object.keys(body)) {
    if (!allowed.includes(key)) return key;
  }
  return null;
}

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;
const SCHEMA_VERSION_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}\.[0-9]+$/;

export function validateEvents(value: unknown): string[] | null {
  if (value === undefined) return ['schema.changed'];
  if (!Array.isArray(value) || value.length !== 1 || value[0] !== 'schema.changed') return null;
  return ['schema.changed'];
}

export function validateDescription(value: unknown): { ok: true; description: string | null } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, description: null };
  if (typeof value !== 'string') return { ok: false };
  if ([...value].length > 200) return { ok: false };
  if (CONTROL_CHARS.test(value)) return { ok: false };
  return { ok: true, description: value };
}

export function validatePinnedVersion(value: unknown): { ok: true; version: string | null } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, version: null };
  if (typeof value !== 'string' || !SCHEMA_VERSION_RE.test(value)) return { ok: false };
  return { ok: true, version: value };
}

export const WEBHOOK_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
