import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { C } from '@/lib/site-copy';

const call = async (tool: string) =>
  (await POST(new NextRequest('http://x/api/mcp', { method: 'POST', body: JSON.stringify({ tool }) }))).json();

describe('/api/mcp settlement rails (VERT 09:32 CT 10/10)', () => {
  it('RLUSD is the default; XRP also accepted; no USDC rail; no X Money', async () => {
    const r = await call('list_settlement_rails');
    expect(r.default).toBe('xrpl_rlusd');
    expect(r.summary).toBe(C.C4);
    expect(r.rails.filter((x: any) => x.default).map((x: any) => x.id)).toEqual(['xrpl_rlusd']);
    expect(r.rails.map((x: any) => x.asset).filter(Boolean)).toEqual(['RLUSD', 'XRP']);
    expect(JSON.stringify(r)).not.toMatch(/x_money|X Money|primary/i);
  });
  it('product rules agree', async () => {
    const r = await call('get_product_rules');
    expect(r.default_settlement_asset).toBe('RLUSD');
    expect(r.settlement_assets).toEqual(['RLUSD', 'XRP']);
    expect(r.settlement_rails).not.toContain('x_money');
    expect(r.settlement_rails).not.toContain('xrpl_usdc');
    expect(r.settlement_rails).toEqual(['xrpl_rlusd', 'xrpl_xrp', 'external']);
    expect(r.settlement_rails[0]).toBe('xrpl_rlusd');
  });
});
