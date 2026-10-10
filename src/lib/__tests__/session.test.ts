import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.mock('server-only', () => ({}));
import { signSession, verifySession, isAllowedOrigin, assertSameOrigin, OriginError, SESSION_MAX_AGE_SECONDS, cookieOptions, SESSION_COOKIE } from '../session';

const SECRET = 'x'.repeat(48);
const now = 1_800_000_000;
const p = { wallet: 'rTestWallet', sid: 'sid-1', iat: now, exp: now + 3600 };

describe('session sign/verify', () => {
  it('round-trips', () => {
    expect(verifySession(signSession(p, SECRET), SECRET, now + 10)).toEqual(p);
  });
  it('rejects wrong secret', () => {
    expect(verifySession(signSession(p, SECRET), 'y'.repeat(48), now)).toBeNull();
  });
  it('rejects tampered body', () => {
    const [, sig] = signSession(p, SECRET).split('.');
    const forged = Buffer.from(JSON.stringify({ ...p, wallet: 'rEvil' })).toString('base64url');
    expect(verifySession(`${forged}.${sig}`, SECRET, now)).toBeNull();
  });
  it('rejects tampered signature', () => {
    const t = signSession(p, SECRET);
    const bad = t.slice(0, -2) + (t.endsWith('AA') ? 'BB' : 'AA');
    expect(verifySession(bad, SECRET, now)).toBeNull();
  });
  it('rejects expired', () => {
    expect(verifySession(signSession(p, SECRET), SECRET, p.exp)).toBeNull();
  });
  it('rejects lifetime > 7 days', () => {
    const long = { ...p, exp: now + SESSION_MAX_AGE_SECONDS + 1 };
    expect(verifySession(signSession(long, SECRET), SECRET, now)).toBeNull();
  });
  it('rejects garbage', () => {
    for (const t of [undefined, null, '', 'a', 'a.b.c', '!!.!!']) expect(verifySession(t as any, SECRET, now)).toBeNull();
  });
  it('cookie attributes are __Host- compliant', () => {
    expect(SESSION_COOKIE.startsWith('__Host-')).toBe(true);
    const o = cookieOptions(10) as Record<string, unknown>;
    expect(o).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
    expect(o.domain).toBeUndefined();
  });
});

describe('origin checks', () => {
  const allowed = ['https://www.ursadefi.com', 'https://ursadefi.com'];
  it('allows listed origins', () => {
    expect(isAllowedOrigin('https://www.ursadefi.com', allowed)).toBe(true);
  });
  it('rejects others / null / lookalikes', () => {
    expect(isAllowedOrigin(null, allowed)).toBe(false);
    expect(isAllowedOrigin('https://evil.com', allowed)).toBe(false);
    expect(isAllowedOrigin('https://www.ursadefi.com.evil.com', allowed)).toBe(false);
    expect(isAllowedOrigin('http://www.ursadefi.com', allowed)).toBe(false);
  });
  it('vercel.app only on preview', () => {
    expect(isAllowedOrigin('https://ursadefi-v1-abc-james-huckabees-projects.vercel.app', allowed, 'preview')).toBe(true);
    expect(isAllowedOrigin('https://ursadefi-v1-abc.vercel.app', allowed, 'preview')).toBe(false);
    expect(isAllowedOrigin('https://ursadefi-v1-abc.vercel.app', allowed, 'production')).toBe(false);
    expect(isAllowedOrigin('https://a.b.vercel.app', allowed, 'preview')).toBe(false);
  });

  describe('assertSameOrigin', () => {
    const saved = { ...process.env };
    beforeEach(() => { process.env.APP_ORIGINS = allowed.join(','); process.env.VERCEL_ENV = 'production'; });
    afterEach(() => { process.env = { ...saved }; });
    const req = (h: Record<string, string>) => new Request('https://www.ursadefi.com/api/x', { method: 'POST', headers: h });
    it('passes good origin', () => expect(() => assertSameOrigin(req({ origin: 'https://www.ursadefi.com' }))).not.toThrow());
    it('falls back to referer', () => expect(() => assertSameOrigin(req({ referer: 'https://ursadefi.com/login' }))).not.toThrow());
    it('throws on bad/missing', () => {
      expect(() => assertSameOrigin(req({ origin: 'https://evil.com' }))).toThrow(OriginError);
      expect(() => assertSameOrigin(req({}))).toThrow(OriginError);
    });
    it('fails closed when APP_ORIGINS unset', () => {
      delete process.env.APP_ORIGINS;
      expect(() => assertSameOrigin(req({ origin: 'https://www.ursadefi.com' }))).toThrow(/APP_ORIGINS/);
    });
  });
});
