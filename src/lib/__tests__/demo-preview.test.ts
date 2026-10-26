import { describe, it, expect, vi, afterEach } from 'vitest';
import { isValidClassicAddress } from 'ripple-address-codec';
import { isDemoPreviewEnabled } from '@/lib/demo-preview-gate';
import { DEMO_INVOICES, DEMO_PAY_VIEW, DEMO_WALLET } from '@/lib/demo-fixtures';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/app/demo/DemoShell', () => ({ default: () => null }));

const DEMO_PAGES = [
  '@/app/demo/page',
  '@/app/demo/dashboard/page',
  '@/app/demo/invoices/new/page',
  '@/app/demo/pay/page',
  '@/app/demo/payment/page',
];

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('demo preview gate', () => {
  it('is off in production, whatever NODE_ENV says', () => {
    expect(isDemoPreviewEnabled({ VERCEL_ENV: 'production', NODE_ENV: 'production' })).toBe(false);
    expect(isDemoPreviewEnabled({ VERCEL_ENV: 'production', NODE_ENV: 'development' })).toBe(false);
  });
  it('is off for a plain production build with no VERCEL_ENV', () => {
    expect(isDemoPreviewEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(isDemoPreviewEnabled({})).toBe(false);
  });
  it('is on for Vercel preview deployments and local dev only', () => {
    expect(isDemoPreviewEnabled({ VERCEL_ENV: 'preview', NODE_ENV: 'production' })).toBe(true);
    expect(isDemoPreviewEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(isDemoPreviewEnabled({ VERCEL_ENV: 'development', NODE_ENV: 'development' })).toBe(true);
  });

  it('the /demo layout 404s in production and renders on preview', async () => {
    const { default: DemoLayout } = await import('@/app/demo/layout');
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(() => DemoLayout({ children: null })).toThrow('NEXT_NOT_FOUND');
    vi.stubEnv('VERCEL_ENV', '');
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => DemoLayout({ children: null })).toThrow('NEXT_NOT_FOUND');
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(() => DemoLayout({ children: null })).not.toThrow();
  });

  // Layouts and pages render in parallel, so every page must 404 on its own too (otherwise the
  // page payload would still stream inside the 404 response).
  it.each(DEMO_PAGES)('%s 404s in production on its own', async (mod) => {
    const { default: Page } = (await import(mod)) as { default: () => unknown };
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(() => Page()).toThrow('NEXT_NOT_FOUND');
    vi.stubEnv('VERCEL_ENV', '');
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => Page()).toThrow('NEXT_NOT_FOUND');
  });
});

describe('demo fixtures', () => {
  it('use DEMO- ids only', () => {
    for (const inv of DEMO_INVOICES) expect(inv.id).toMatch(/^DEMO-/);
    expect(DEMO_PAY_VIEW.id).toMatch(/^DEMO-/);
  });
  it('use addresses that can never be real XRPL accounts', () => {
    expect(isValidClassicAddress(DEMO_WALLET)).toBe(false);
    for (const inv of DEMO_INVOICES) expect(isValidClassicAddress(inv.receiver)).toBe(false);
    expect(isValidClassicAddress(DEMO_PAY_VIEW.receiver)).toBe(false);
  });
  it('carry no pay tokens', () => {
    for (const inv of DEMO_INVOICES) expect(inv.pay_token ?? null).toBeNull();
  });
});
