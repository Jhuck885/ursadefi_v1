import { describe, it, expect } from 'vitest';
import {
  parseX402Enabled,
  parsePilotWallets,
  readPilotStatus,
  isPilotCreatorAllowed,
  pilotDenyReason,
} from '@/lib/pilot';

const A = 'rHUh9qqwb6NG3vC8WYjbxi8N3koehqhoG9';
const B = 'rhmfXAwnqjQ68kx1tDmPtEHrn76nmqWpLy';

describe('parseX402Enabled', () => {
  it('defaults off for unset / empty / garbage', () => {
    expect(parseX402Enabled(undefined)).toBe(false);
    expect(parseX402Enabled('')).toBe(false);
    expect(parseX402Enabled('0')).toBe(false);
    expect(parseX402Enabled('false')).toBe(false);
    expect(parseX402Enabled('no')).toBe(false);
    expect(parseX402Enabled('maybe')).toBe(false);
  });
  it('accepts 1/true/yes/on (case-insensitive)', () => {
    for (const v of ['1', 'true', 'TRUE', 'yes', 'On']) {
      expect(parseX402Enabled(v)).toBe(true);
    }
  });
});

describe('parsePilotWallets', () => {
  it('drops invalid entries and trims', () => {
    const s = parsePilotWallets(` ${A}, not-an-address, ${B}, `);
    expect(s.has(A)).toBe(true);
    expect(s.has(B)).toBe(true);
    expect(s.size).toBe(2);
  });
  it('empty when unset', () => {
    expect(parsePilotWallets(undefined).size).toBe(0);
  });
});

describe('isPilotCreatorAllowed / pilotDenyReason', () => {
  it('blocks everyone when switch off even if allowlisted', () => {
    const status = readPilotStatus('false', A);
    expect(isPilotCreatorAllowed(A, status)).toBe(false);
    expect(pilotDenyReason(A, status)).toBe('pilot_off');
  });
  it('blocks when on but wallet not listed', () => {
    const status = readPilotStatus('true', A);
    expect(isPilotCreatorAllowed(B, status)).toBe(false);
    expect(pilotDenyReason(B, status)).toBe('not_allowlisted');
  });
  it('allows only listed wallets when on', () => {
    const status = readPilotStatus('on', `${A},${B}`);
    expect(isPilotCreatorAllowed(A, status)).toBe(true);
    expect(isPilotCreatorAllowed(B, status)).toBe(true);
    expect(pilotDenyReason(A, status)).toBe(null);
  });
  it('empty allowlist blocks even when on', () => {
    const status = readPilotStatus('true', '');
    expect(isPilotCreatorAllowed(A, status)).toBe(false);
    expect(pilotDenyReason(A, status)).toBe('not_allowlisted');
  });
  it('invalid wallet', () => {
    const status = readPilotStatus('true', A);
    expect(pilotDenyReason('demo_abc', status)).toBe('invalid_wallet');
    expect(pilotDenyReason(null, status)).toBe('invalid_wallet');
  });
});

describe('readPilotStatus defaults (process env unset in unit call)', () => {
  it('explicit undefined args → off + empty', () => {
    const s = readPilotStatus(undefined, undefined);
    expect(s.enabled).toBe(false);
    expect(s.allowlist).toEqual([]);
  });
});
