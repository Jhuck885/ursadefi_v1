import { describe, it, expect } from 'vitest';
import { newInvoiceId, isServerInvoiceId, isPreviewId, idForServerSave, replaceLocalInvoice, withoutPreviews, SERVER_INVOICE_ID } from '../invoice-id';
import { calcPlatformFee } from '../constants';

describe('invoice ids', () => {
  it('new ids are INV-<ms>-<12 hex> and pass the server check', () => {
    const id = newInvoiceId(1791680628674);
    expect(id).toMatch(/^INV-1791680628674-[0-9a-f]{12}$/);
    expect(SERVER_INVOICE_ID.test(id)).toBe(true);
    expect(newInvoiceId()).not.toBe(newInvoiceId());
  });
  it('PREVIEW ids are never server ids and get a fresh id on save/retry', () => {
    expect(isPreviewId('PREVIEW-1791680628674')).toBe(true);
    expect(isServerInvoiceId('PREVIEW-1791680628674')).toBe(false);
    expect(idForServerSave('PREVIEW-1791680628674')).toMatch(/^INV-\d+-[0-9a-f]{12}$/);
    expect(idForServerSave('')).toMatch(/^INV-/);
    expect(idForServerSave('INV-1791680628674-abcdef012345')).toBe('INV-1791680628674-abcdef012345');
  });
  it('replaces the local copy with the server row and drops preview copies', () => {
    const list = [
      { id: 'PREVIEW-1', total: 25.25 },
      { id: 'INV-1-aaaaaaaaaaaa', total: 50.5 },
    ] as any[];
    const out = replaceLocalInvoice(list, 'PREVIEW-1', { id: 'INV-2-bbbbbbbbbbbb', pay_token: 'tok', destination_tag: 12345, status: 'draft' });
    expect(out.map((i) => i.id)).toEqual(['INV-2-bbbbbbbbbbbb', 'INV-1-aaaaaaaaaaaa']);
    expect(out[0]).toMatchObject({ total: 25.25, pay_token: 'tok', destination_tag: 12345, local_only: false });
    expect(withoutPreviews(list).map((i) => i.id)).toEqual(['INV-1-aaaaaaaaaaaa']);
  });
});

describe('fee model', () => {
  it('a $25 invoice is $25.13: client pays subtotal + platform fee (half-up from $0.125)', () => {
    const fee = calcPlatformFee(25);
    expect(fee).toBe(0.13);
    expect(Math.round((25 + fee) * 100) / 100).toBe(25.13);
  });
});
