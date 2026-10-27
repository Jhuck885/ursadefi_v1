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
  it('denies whitespace-padded / case-tweaked seller wallet (fail closed, no bypass)', () => {
    const status = readPilotStatus('true', A);
    expect(isPilotCreatorAllowed(` ${A} `, status)).toBe(false);
    expect(isPilotCreatorAllowed(`\t${A}\n`, status)).toBe(false);
    expect(pilotDenyReason(` ${A} `, status)).toBe('invalid_wallet');
    // Classic addresses are case-sensitive; a case-tweaked twin must not match.
    const tweaked = A.slice(0, -1) + (A.endsWith('a') ? 'A' : A.endsWith('A') ? 'a' : A.slice(-1).toLowerCase() === A.slice(-1) ? A.slice(-1).toUpperCase() : A.slice(-1).toLowerCase());
    if (tweaked !== A && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(tweaked)) {
      expect(isPilotCreatorAllowed(tweaked, status)).toBe(false);
      expect(pilotDenyReason(tweaked, status)).toBe('not_allowlisted');
    } else {
      // Fallback: force a known case change on a letter inside the address body.
      const body = A.slice(1);
      const flipped = 'r' + body.replace(/[a-zA-Z]/, (ch) => (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase()));
      expect(flipped).not.toBe(A);
      expect(isPilotCreatorAllowed(flipped, status)).toBe(false);
      expect(pilotDenyReason(flipped, status)).toBe('not_allowlisted');
    }
  });
});

describe('readPilotStatus defaults (process env unset in unit call)', () => {
  it('explicit undefined args → off + empty', () => {
    const s = readPilotStatus(undefined, undefined);
    expect(s.enabled).toBe(false);
    expect(s.allowlist).toEqual([]);
  });
});
