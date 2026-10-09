import { describe, it, expect, vi, afterEach } from 'vitest';
vi.mock('server-only', () => ({}));
import { serverEnv } from '../env.server';
const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; });
describe('env.server', () => {
  it('fails closed at call time without leaking value', () => {
    delete process.env.SESSION_SECRET;
    expect(() => serverEnv.sessionSecret()).toThrow('[env] SESSION_SECRET is not set');
    process.env.SESSION_SECRET = 'short-secret-value';
    expect(() => serverEnv.sessionSecret()).toThrow(/at least 32/);
    try { serverEnv.sessionSecret(); } catch (e) { expect(String(e)).not.toContain('short-secret-value'); }
  });
  it('parses APP_ORIGINS', () => {
    process.env.APP_ORIGINS = 'https://a.com/, https://b.com';
    expect(serverEnv.appOrigins()).toEqual(['https://a.com', 'https://b.com']);
  });
});
