import { describe, it, expect, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/dal/core', () => ({ DalError: class extends Error { constructor(public status: number, m: string) { super(m); } }, db: () => ({}), requireWallet: async () => 'r' }));
import { validateLogoDataUrl } from '@/lib/dal/profile';
describe('profile logo validation', () => {
  it('accepts small png/jpeg/webp/gif', () => {
    for (const t of ['png', 'jpeg', 'webp', 'gif']) expect(validateLogoDataUrl(`data:image/${t};base64,AAAA`)).toBeTruthy();
  });
  it('rejects svg and junk', () => {
    expect(() => validateLogoDataUrl('data:image/svg+xml;base64,AAAA')).toThrow(/PNG/);
    expect(() => validateLogoDataUrl('javascript:x')).toThrow();
  });
  it('rejects >300KB', () => {
    const big = 'data:image/png;base64,' + 'A'.repeat(Math.ceil((300 * 1024 + 3) / 3) * 4);
    expect(() => validateLogoDataUrl(big)).toThrow(/300KB/);
  });
});
