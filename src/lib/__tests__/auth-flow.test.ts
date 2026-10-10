import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('server-only', () => ({}));

// ---- in-memory cookie jar (next/headers) ----
const cookieJar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (n: string) => (cookieJar.has(n) ? { name: n, value: cookieJar.get(n)! } : undefined),
    set: (n: string, v: string, o?: { maxAge?: number }) => {
      if (!v || o?.maxAge === 0) cookieJar.delete(n);
      else cookieJar.set(n, v);
    },
  }),
}));

// ---- fake Supabase (auth_sessions / auth_attempts) ----
type Row = Record<string, any>;
const tables: Record<string, Row[]> = { auth_sessions: [], auth_attempts: [], used_signin_uuids: [] };
let dbDown = false;
function query(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'insert' | 'update' | 'upsert' = 'select';
  let payload: Row = {};
  let countHead = false;
  const err = () => ({ data: null, count: null, error: { code: '42P01', message: 'relation does not exist' } });
  const run = () => {
    if (dbDown) return err();
    const rows = tables[table].filter((r) => filters.every((f) => f(r)));
    if (op === 'insert') {
      tables[table].push({ id: tables[table].length + 1, created_at: new Date().toISOString(), ...payload });
      return { data: null, error: null };
    }
    if (op === 'upsert') {
      if (tables[table].some((r) => r.uuid === payload.uuid)) return { data: [], error: null };
      tables[table].push({ ...payload });
      return { data: [{ uuid: payload.uuid }], error: null };
    }
    if (op === 'update') {
      rows.forEach((r) => Object.assign(r, payload));
      return { data: null, error: null };
    }
    return countHead ? { data: null, count: rows.length, error: null } : { data: rows, error: null };
  };
  const b: any = {
    select: (_c: string, o?: { head?: boolean }) => ((countHead = countHead || !!o?.head), b),
    insert: (p: Row) => ((op = 'insert'), (payload = p), b),
    upsert: (p: Row) => ((op = 'upsert'), (payload = p), b),
    update: (p: Row) => ((op = 'update'), (payload = p), b),
    eq: (k: string, v: any) => (filters.push((r) => r[k] === v), b),
    is: (k: string, v: any) => (filters.push((r) => (r[k] ?? null) === v), b),
    gte: (k: string, v: string) => (filters.push((r) => r[k] >= v), b),
    maybeSingle: async () => {
      const res: any = run();
      return res.error ? res : { data: res.data?.[0] ?? null, error: null };
    },
    then: (ok: any, ko: any) => Promise.resolve(run()).then(ok, ko),
  };
  return b;
}
vi.mock('../supabase-admin', () => ({ getSupabaseAdmin: () => ({ from: query }) }));

// ---- fake Xaman ----
const xaman = { create: vi.fn(), get: vi.fn() };
vi.mock('../xaman.server', async (orig) => ({
  ...(await orig<typeof import('../xaman.server')>()),
  getXumm: () => ({ payload: { create: xaman.create, get: xaman.get } }),
}));

const ORIGIN = 'https://www.ursadefi.com';
const WALLET = 'rs6nu5gcDn6HYLzd6HCFNLp6UjXDyYYTQi';
const UUID = '11111111-2222-3333-4444-555555555555';

function req(path: string, method = 'GET', headers: Record<string, string> = { origin: ORIGIN }) {
  return new Request(`${ORIGIN}${path}`, { method, headers: { 'x-vercel-forwarded-for': '203.0.113.9', ...headers } });
}
function statusReq(uuid: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = { origin: ORIGIN }) {
  return new Request(`${ORIGIN}/api/auth/xaman/status`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ uuid, ...extra }),
  });
}
function signedPayload(over: any = {}) {
  return {
    meta: { uuid: UUID, signed: true, resolved: true, expired: false, cancelled: false },
    payload: { tx_type: 'SignIn' },
    custom_meta: { identifier: xaman.create.mock.calls.at(-1)?.[0]?.custom_meta?.identifier },
    response: { account: WALLET },
    ...over,
  };
}

let start: typeof import('../../app/api/auth/xaman/start/route');
let status: typeof import('../../app/api/auth/xaman/status/route');
let logout: typeof import('../../app/api/auth/logout/route');
let session: typeof import('../session');

beforeEach(async () => {
  process.env.SESSION_SECRET = 's'.repeat(48);
  process.env.APP_ORIGINS = 'https://www.ursadefi.com,https://ursadefi.com';
  process.env.VERCEL_ENV = 'production';
  cookieJar.clear();
  tables.auth_sessions = [];
  tables.auth_attempts = [];
  tables.used_signin_uuids = [];
  dbDown = false;
  xaman.create.mockReset().mockResolvedValue({ uuid: UUID, refs: { qr_png: 'https://x/qr.png' }, next: { always: 'https://xumm.app/sign/' + UUID } });
  xaman.get.mockReset();
  start = await import('../../app/api/auth/xaman/start/route');
  status = await import('../../app/api/auth/xaman/status/route');
  logout = await import('../../app/api/auth/logout/route');
  session = await import('../session');
});

async function signIn() {
  expect((await start.POST(req('/api/auth/xaman/start', 'POST'))).status).toBe(200);
  xaman.get.mockResolvedValue(signedPayload());
  return status.POST(statusReq(UUID));
}

describe('xaman start', () => {
  it('returns only uuid/qr/next and sets a signed nonce cookie', async () => {
    const res = await start.POST(req('/api/auth/xaman/start', 'POST'));
    expect(Object.keys(await res.json()).sort()).toEqual(['next', 'qr', 'uuid']);
    expect(cookieJar.has(session.XAMAN_NONCE_COOKIE)).toBe(true);
    expect(xaman.create.mock.calls[0][0].txjson.TransactionType).toBe('SignIn');
  });
  it('rejects a foreign origin', async () => {
    expect((await start.POST(req('/api/auth/xaman/start', 'POST', { origin: 'https://evil.com' }))).status).toBe(403);
  });
  it('rate-limits 10 per window, then locks out', async () => {
    for (let i = 0; i < 10; i++) expect((await start.POST(req('/api/auth/xaman/start', 'POST'))).status).toBe(200);
    const r = await start.POST(req('/api/auth/xaman/start', 'POST'));
    expect(r.status).toBe(429);
    expect(r.headers.get('retry-after')).toBe('1800');
    expect(tables.auth_attempts.some((a) => a.key.startsWith('lock:'))).toBe(true);
    // lockout persists even if the window rows are cleared
    tables.auth_attempts = tables.auth_attempts.filter((a) => a.key.startsWith('lock:'));
    expect((await start.POST(req('/api/auth/xaman/start', 'POST'))).status).toBe(429);
    // other IPs unaffected
    expect((await start.POST(req('/api/auth/xaman/start', 'POST', { origin: ORIGIN, 'x-vercel-forwarded-for': '198.51.100.1' }))).status).toBe(200);
  });
  it('fails closed with 503 when auth tables are missing', async () => {
    dbDown = true;
    expect((await start.POST(req('/api/auth/xaman/start', 'POST'))).status).toBe(503);
    expect(xaman.create).not.toHaveBeenCalled();
  });
});

describe('xaman status', () => {
  it('rejects without nonce cookie', async () => {
    expect((await status.POST(statusReq(UUID))).status).toBe(400);
    expect(xaman.get).not.toHaveBeenCalled();
  });
  it('rejects a uuid that does not match the nonce', async () => {
    await start.POST(req('/api/auth/xaman/start', 'POST'));
    const other = '99999999-2222-3333-4444-555555555555';
    expect((await status.POST(statusReq(other))).status).toBe(400);
    expect(xaman.get).not.toHaveBeenCalled();
  });
  it('rejects a forged nonce cookie', async () => {
    await start.POST(req('/api/auth/xaman/start', 'POST'));
    cookieJar.set(session.XAMAN_NONCE_COOKIE, cookieJar.get(session.XAMAN_NONCE_COOKIE)!.slice(0, -3) + 'AAA');
    expect((await status.POST(statusReq(UUID))).status).toBe(400);
  });
  it('pending stays pending, no session', async () => {
    await start.POST(req('/api/auth/xaman/start', 'POST'));
    xaman.get.mockResolvedValue(signedPayload({ meta: { uuid: UUID, signed: false, resolved: false, expired: false } }));
    expect(await (await status.POST(statusReq(UUID))).json()).toEqual({ status: 'pending' });
    expect(cookieJar.has(session.SESSION_COOKIE)).toBe(false);
  });
  it('rejects a non-SignIn payload and an identifier mismatch', async () => {
    await start.POST(req('/api/auth/xaman/start', 'POST'));
    xaman.get.mockResolvedValue(signedPayload({ payload: { tx_type: 'Payment' } }));
    expect((await status.POST(statusReq(UUID))).status).toBe(401);
    await start.POST(req('/api/auth/xaman/start', 'POST'));
    xaman.get.mockResolvedValue(signedPayload({ custom_meta: { identifier: 'someone-else' } }));
    expect((await status.POST(statusReq(UUID))).status).toBe(401);
    expect(cookieJar.has(session.SESSION_COOKIE)).toBe(false);
  });
  it('signed: returns server wallet, sets session, clears nonce, persists row', async () => {
    const res = await signIn();
    expect(await res.json()).toEqual({ wallet: WALLET });
    expect(cookieJar.has(session.XAMAN_NONCE_COOKIE)).toBe(false);
    const s = await session.readSession();
    expect(s?.wallet).toBe(WALLET);
    expect(tables.auth_sessions).toHaveLength(1);
    expect(tables.auth_sessions[0].sid).toBe(s?.sid);
  });
  it('ignores any client-sent wallet', async () => {
    await start.POST(req('/api/auth/xaman/start', 'POST'));
    xaman.get.mockResolvedValue(signedPayload());
    const res = await status.POST(statusReq(UUID, { wallet: 'rEvilEvilEvilEvilEvilEvilEvil' }));
    expect((await res.json()).wallet).toBe(WALLET);
  });
  it('rotation: a second sign-in mints a new sid and revokes the old one', async () => {
    await signIn();
    tables.used_signin_uuids = []; // mocked Xaman reuses the same uuid
    const first = (await session.readSession())!.sid;
    await signIn();
    const second = (await session.readSession())!.sid;
    expect(second).not.toBe(first);
    expect(tables.auth_sessions.find((r) => r.sid === first)?.revoked_at).toBeTruthy();
  });
});

describe('R1 single-use uuid + R5 POST', () => {
  it('replaying a used uuid with a fresh nonce is rejected', async () => {
    expect((await signIn()).status).toBe(200);
    expect(tables.used_signin_uuids).toHaveLength(1);
    cookieJar.delete(session.SESSION_COOKIE);
    const r = await signIn(); // new nonce cookie for the same uuid
    expect(r.status).toBe(401);
    expect(cookieJar.has(session.SESSION_COOKIE)).toBe(false);
    expect(tables.auth_sessions).toHaveLength(1);
  });
  it('status is POST-only with origin check and JSON body', async () => {
    expect('GET' in status).toBe(false);
    await start.POST(req('/api/auth/xaman/start', 'POST'));
    expect((await status.POST(statusReq(UUID, {}, { origin: 'https://evil.com' }))).status).toBe(403);
    expect((await status.POST(new Request(`${ORIGIN}/api/auth/xaman/status`, { method: 'POST', headers: { origin: ORIGIN }, body: 'nope' }))).status).toBe(400);
  });
});

describe('R3 client IP', () => {
  const h = (o: Record<string, string>) => new Request('https://x/', { headers: o });
  it('prefers x-vercel-forwarded-for', async () => {
    const { clientIp } = await import('../auth-store');
    expect(clientIp(h({ 'x-vercel-forwarded-for': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }), false)).toBe('1.1.1.1');
    expect(clientIp(h({ 'x-vercel-forwarded-for': '1.1.1.1, 3.3.3.3' }), true)).toBe('1.1.1.1');
  });
  it('on Vercel falls back to x-forwarded-for; off Vercel ignores it', async () => {
    const { clientIp } = await import('../auth-store');
    expect(clientIp(h({ 'x-forwarded-for': '2.2.2.2' }), true)).toBe('2.2.2.2');
    expect(clientIp(h({ 'x-forwarded-for': '2.2.2.2', 'x-real-ip': '4.4.4.4' }), false)).toBe('unknown');
    expect(clientIp(h({}), true)).toBe('unknown');
  });
});

describe('logout + readSession (F1)', () => {
  it('copied cookie stops working after logout', async () => {
    await signIn();
    const stolen = cookieJar.get(session.SESSION_COOKIE)!;
    expect((await logout.POST(req('/api/auth/logout', 'POST'))).status).toBe(200);
    expect(cookieJar.has(session.SESSION_COOKIE)).toBe(false);
    cookieJar.set(session.SESSION_COOKIE, stolen);
    expect(await session.readSession()).toBeNull();
    expect(await session.readSessionCookie()).not.toBeNull(); // signature alone still valid
  });
  it('readSession is null for unknown or expired sid, and when DB is down', async () => {
    await signIn();
    tables.auth_sessions[0].expires_at = new Date(Date.now() - 1000).toISOString();
    expect(await session.readSession()).toBeNull();
    tables.auth_sessions = [];
    expect(await session.readSession()).toBeNull();
    await signIn();
    dbDown = true;
    expect(await session.readSession()).toBeNull();
  });
  it('logout rejects foreign origin', async () => {
    expect((await logout.POST(req('/api/auth/logout', 'POST', { origin: 'https://evil.com' }))).status).toBe(403);
  });
});

describe('F2 preview origins', () => {
  const allowed = ['https://www.ursadefi.com'];
  it('allows only this project on preview', () => {
    const own = 'https://ursadefi-v1-abc123-james-huckabees-projects.vercel.app';
    const branch = 'https://ursadefi-v1-git-feat-x-james-huckabees-projects.vercel.app';
    expect(session.isAllowedOrigin(own, allowed, 'preview')).toBe(true);
    expect(session.isAllowedOrigin(branch, allowed, 'preview')).toBe(true);
    expect(session.isAllowedOrigin(own, allowed, 'production')).toBe(false);
    expect(session.isAllowedOrigin('https://evil.vercel.app', allowed, 'preview')).toBe(false);
    expect(session.isAllowedOrigin('https://ursadefi-v1-abc-evilteam.vercel.app', allowed, 'preview')).toBe(false);
    expect(session.isAllowedOrigin('http://ursadefi-v1-abc-james-huckabees-projects.vercel.app', allowed, 'preview')).toBe(false);
  });
  it('allows VERCEL_URL / VERCEL_BRANCH_URL hosts on preview only', () => {
    expect(session.isAllowedOrigin('https://custom-xyz.vercel.app', allowed, 'preview', ['custom-xyz.vercel.app'])).toBe(true);
    expect(session.isAllowedOrigin('https://custom-xyz.vercel.app', allowed, 'production', ['custom-xyz.vercel.app'])).toBe(false);
  });
  it('assertSameOrigin reads VERCEL_URL on preview', () => {
    process.env.VERCEL_ENV = 'preview';
    process.env.VERCEL_URL = 'some-host.vercel.app';
    expect(() => session.assertSameOrigin(new Request('https://x/', { headers: { origin: 'https://some-host.vercel.app' } }))).not.toThrow();
    expect(() => session.assertSameOrigin(new Request('https://x/', { headers: { origin: 'https://other.vercel.app' } }))).toThrow();
    delete process.env.VERCEL_URL;
  });
});
