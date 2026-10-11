import { describe, it, expect, vi, afterEach } from 'vitest';
import { chooseProfileOnLoad, saveOutcome } from '../profile-save';
import { logRefusal } from '../dal/refusal-log';


describe('profile save feedback', () => {
  it('only a successful account save counts as saved', () => {
    expect(saveOutcome({ error: null })).toEqual({ kind: 'saved' });
  });
  it('401 asks the user to sign in again', () => {
    expect(saveOutcome({ error: 'Not signed in', status: 401 })).toEqual({ kind: 'local', message: "You're signed out. Sign in again, then save." });
  });
  it('403 and 422 show the server message', () => {
    expect(saveOutcome({ error: 'Forbidden', status: 403 })).toEqual({ kind: 'local', message: 'Forbidden' });
    expect(saveOutcome({ error: 'Logo must be 300KB or smaller', status: 422 })).toEqual({ kind: 'local', message: 'Logo must be 300KB or smaller' });
  });
  it('other failures are still reported, never as saved', () => {
    expect(saveOutcome({ error: 'Network error' }).kind).toBe('local');
    expect(saveOutcome({ error: 'Profile store unavailable', status: 503 }).kind).toBe('local');
  });
});

describe('profile load merge', () => {
  const local = { logoDataUrl: 'data:image/png;base64,AAAA', companyName: 'Local Co' };
  const cloud = { logoDataUrl: '', companyName: 'Cloud Co' };
  it('a pending device copy is not wiped by the account copy', () => {
    expect(chooseProfileOnLoad(local, cloud, true, true)).toEqual({ profile: local, source: 'local' });
  });
  it('with nothing pending, the account copy wins as before', () => {
    expect(chooseProfileOnLoad(local, cloud, true, false)).toEqual({ profile: cloud, source: 'cloud' });
  });
  it('an account copy without identity does not replace the device copy', () => {
    expect(chooseProfileOnLoad(local, cloud, false, false)).toEqual({ profile: local, source: 'local' });
    expect(chooseProfileOnLoad(null, null, false, false)).toEqual({ profile: null, source: 'none' });
  });
});

describe('profile route refusal logging', () => {
  afterEach(() => vi.restoreAllMocks());
  it('logs 401/403/422 with the status code only', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const s of [401, 403, 422]) logRefusal('PUT', s);
    expect(warn.mock.calls.map((c) => c.join(' '))).toEqual(['[profile] PUT refused: 401', '[profile] PUT refused: 403', '[profile] PUT refused: 422']);
  });
  it('does not log success or other statuses', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const s of [200, 400, 404, 503]) logRefusal('PUT', s);
    expect(warn).not.toHaveBeenCalled();
  });
});

import { migrateLegacyProfile, readDeviceProfile, readDeviceProfileJson, profileKey, pendingKey, LEGACY_PROFILE_KEY, LEGACY_PENDING_KEY, chooseProfileOnLoad as choose } from '../profile-save';

function store(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    get length() { return m.size; },
  };
}
const A = 'rAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const B = 'rBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';

describe('per-wallet device profile', () => {
  it("A pending, then load as B: B gets its own account profile; A's data is neither shown nor saved", () => {
    const s = store();
    s.setItem(profileKey(A), JSON.stringify({ companyName: 'A Co', logoDataUrl: 'data:image/png;base64,AAAA' }));
    s.setItem(pendingKey(A), '1');
    const dev = readDeviceProfile(s, B);
    expect(dev).toEqual({ raw: null, pending: false });
    const cloudB = { companyName: 'B Co', logoDataUrl: '' };
    const pick = choose(dev.raw ? JSON.parse(dev.raw) : null, cloudB, true, dev.pending);
    expect(pick).toEqual({ profile: cloudB, source: 'cloud' });
    // A's copy and marker are untouched and nothing was written under B from A.
    expect(s.getItem(pendingKey(A))).toBe('1');
    expect(JSON.parse(s.getItem(profileKey(A))!).companyName).toBe('A Co');
    expect(s.getItem(profileKey(B))).toBeNull();
    expect(readDeviceProfileJson(s, B)).toEqual({});
  });
  it('migrates the old copy only when its stored owner is the current wallet', () => {
    const raw = JSON.stringify({ companyName: 'Old', walletAddress: A });
    const s = store({ [LEGACY_PROFILE_KEY]: raw, [LEGACY_PENDING_KEY]: '1' });
    migrateLegacyProfile(s, A);
    expect(s.getItem(profileKey(A))).toBe(raw);
    expect(s.getItem(pendingKey(A))).toBe('1');
    expect(s.getItem(LEGACY_PROFILE_KEY)).toBeNull();
    expect(s.getItem(LEGACY_PENDING_KEY)).toBeNull();
    const w = store({ [LEGACY_PROFILE_KEY]: JSON.stringify({ wallet: A }) });
    migrateLegacyProfile(w, A);
    expect(w.getItem(profileKey(A))).not.toBeNull();
  });
  it('discards a legacy copy with no owner and never sets it pending for B', () => {
    const s = store({ [LEGACY_PROFILE_KEY]: '{"companyName":"Old"}', [LEGACY_PENDING_KEY]: '1' });
    expect(readDeviceProfile(s, B)).toEqual({ raw: null, pending: false });
    expect(s.getItem(profileKey(B))).toBeNull();
    expect(s.getItem(pendingKey(B))).toBeNull();
    expect(s.getItem(LEGACY_PROFILE_KEY)).toBeNull();
    expect(s.getItem(LEGACY_PENDING_KEY)).toBeNull();
    const bad = store({ [LEGACY_PROFILE_KEY]: 'not json', [LEGACY_PENDING_KEY]: '1' });
    migrateLegacyProfile(bad, B);
    expect(bad.getItem(pendingKey(B))).toBeNull();
  });
  it('discards a legacy copy whose owner is a different wallet', () => {
    const s = store({ [LEGACY_PROFILE_KEY]: JSON.stringify({ companyName: 'A Co', walletAddress: A }), [LEGACY_PENDING_KEY]: '1' });
    migrateLegacyProfile(s, B);
    expect(s.getItem(profileKey(B))).toBeNull();
    expect(s.getItem(pendingKey(B))).toBeNull();
    expect(s.getItem(LEGACY_PROFILE_KEY)).toBeNull();
    migrateLegacyProfile(s, A); // already discarded
    expect(s.getItem(profileKey(A))).toBeNull();
  });
  it("doesn't overwrite an existing per-wallet copy; no wallet reads nothing", () => {
    const s = store({ [LEGACY_PROFILE_KEY]: JSON.stringify({ companyName: 'Old', wallet: A }), [profileKey(A)]: '{"companyName":"New"}' });
    migrateLegacyProfile(s, A);
    expect(s.getItem(profileKey(A))).toBe('{"companyName":"New"}');
    expect(readDeviceProfile(s, null)).toEqual({ raw: null, pending: false });
  });
});

import { clearDemoKeys, LEGACY_DEMO_WALLET_ADDRESS } from '../demo';

describe('demo reset and per-wallet keys', () => {
  it("clears demo wallets' per-wallet keys and the old shared keys, keeps a real wallet's", () => {
    const D = 'demo_abc123';
    const s = store({
      [profileKey(D)]: '{"companyName":"Demo"}',
      [pendingKey(D)]: '1',
      [profileKey(LEGACY_DEMO_WALLET_ADDRESS)]: '{}',
      [profileKey(A)]: '{"companyName":"Real"}',
      [pendingKey(A)]: '1',
      [LEGACY_PROFILE_KEY]: '{}',
      [LEGACY_PENDING_KEY]: '1',
      invoices: '[]',
      ursadefi_other: 'x',
    });
    clearDemoKeys(s as any);
    expect(Array.from(s.m.keys()).sort()).toEqual([pendingKey(A), profileKey(A)].sort());
  });
});
