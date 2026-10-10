import { describe, it, expect, vi, afterEach } from 'vitest';
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND'); } }));

describe('/dev/avatar is preview-only', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('404s in production', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const { default: Page } = await import('../../app/dev/avatar/page');
    expect(() => Page()).toThrow('NOT_FOUND');
  });
  it('renders on previews', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    const { default: Page } = await import('../../app/dev/avatar/page');
    expect(Page()).toBeTruthy();
  });
});
