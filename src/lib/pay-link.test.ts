import { describe, it, expect, vi } from 'vitest';
import { buildPayLink, tokenFromHash, readAndStripPayToken } from './pay-link';

const T = 'a'.repeat(64);
describe('pay link', () => {
  it('builds the fragment link on www.ursadefi.com, never a query string', () => {
    const l = buildPayLink('INV-1-abc', T)!;
    expect(l).toBe(`https://www.ursadefi.com/pay/INV-1-abc#t=${T}`);
    expect(new URL(l).search).toBe('');
    expect(buildPayLink('INV-1', null)).toBeNull();
    expect(buildPayLink('INV-1', 'short')).toBeNull();
  });
  it('parses #t= and rejects junk', () => {
    expect(tokenFromHash(`#t=${T}`)).toBe(T);
    expect(tokenFromHash('#t=<script>')).toBeNull();
    expect(tokenFromHash('')).toBeNull();
  });
  it('strips the fragment from the address bar after reading it', () => {
    const replaceState = vi.fn();
    const w = { location: { hash: `#t=${T}`, pathname: '/pay/INV-1', search: '' }, history: { replaceState } };
    expect(readAndStripPayToken(w)).toBe(T);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/pay/INV-1');
  });
});
