import { describe, it, expect, vi } from 'vitest';
vi.mock('@/lib/data-client', () => ({ api: { listInvoices: async () => ({ data: [] }) } }));
import { withServerTag } from '../invoice-server-fill';

describe('withServerTag', () => {
  it('uses the server address+tag pair when the local address differs', async () => {
    const inv: any = { id: 'INV-1', receiver: 'rLOCALxxxxxxxxxxxxxxxxxxxxxxxxx', destination_tag: null };
    const out = await withServerTag(inv, async () => ({ data: [{ id: 'INV-1', receiver: 'rSERVERxxxxxxxxxxxxxxxxxxxxxxxx', destination_tag: 77 }] }));
    expect(out.receiver).toBe('rSERVERxxxxxxxxxxxxxxxxxxxxxxxx');
    expect(out.destination_tag).toBe(77);
  });
  it('a local copy with a valid tag and a different address still gets the server pair', async () => {
    const inv: any = { id: 'INV-1', receiver: 'rLOCALxxxxxxxxxxxxxxxxxxxxxxxxx', destination_tag: 12345 };
    const out = await withServerTag(inv, async () => ({ data: [{ id: 'INV-1', receiver: 'rSERVERxxxxxxxxxxxxxxxxxxxxxxxx', destination_tag: 99 }] }));
    expect(out).toMatchObject({ receiver: 'rSERVERxxxxxxxxxxxxxxxxxxxxxxxx', destination_tag: 99 });
  });
  it('fetch failure -> local copy', async () => {
    const inv: any = { id: 'INV-1', receiver: 'rL', destination_tag: 12345 };
    expect(await withServerTag(inv, async () => { throw new Error('x'); })).toBe(inv);
  });
  it('server row without a tag -> tag null; no row -> unchanged; preview skipped', async () => {
    const inv: any = { id: 'INV-1', receiver: 'rL', destination_tag: 5.5 };
    expect((await withServerTag(inv, async () => ({ data: [{ id: 'INV-1', receiver: '', destination_tag: null }] }))).destination_tag).toBeNull();
    expect(await withServerTag(inv, async () => ({ data: [] }))).toBe(inv);
    const list = vi.fn(async () => ({ data: [] }));
    await withServerTag({ id: 'PREVIEW-1' } as any, list);
    expect(list).not.toHaveBeenCalled();
  });
});
