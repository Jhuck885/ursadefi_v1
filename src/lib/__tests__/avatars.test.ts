import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { AVATARS, AVATAR_IDS, DEFAULT_AVATAR, avatarOrDefault, avatarColor, isAvatarId } from '../avatars';

describe('preset avatars', () => {
  it('bear default plus 5 colour variants, local colours only', () => {
    expect(DEFAULT_AVATAR).toBe('bear');
    expect(AVATARS).toHaveLength(6);
    expect(avatarColor('bear')).toBeNull();
    for (const a of AVATARS.slice(1)) expect(a.color).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('falls back to the default for missing or unknown values', () => {
    for (const v of [undefined, null, '', 'nope', 7]) expect(avatarOrDefault(v)).toBe('bear');
    expect(avatarOrDefault('bear-rose')).toBe('bear-rose');
    expect(isAvatarId('bear-violet')).toBe(true);
  });
  it('0007 CHECK constraint lists exactly the same ids', () => {
    const sql = readFileSync('supabase/migrations/0007_profile_avatar.sql', 'utf8');
    const m = sql.match(/avatar in \(([^)]*)\)\);/)!;
    const ids = m[1].split(',').map((s) => s.trim().replace(/'/g, ''));
    expect(ids).toEqual([...AVATAR_IDS]);
  });
});
