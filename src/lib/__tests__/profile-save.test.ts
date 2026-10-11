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
