/**
 * Agent-pay pilot gate (Batch 1).
 *
 * Env/config only — no database. Defaults fail closed:
 *   X402_ENABLED unset/false → agent pay blocked for everyone
 *   X402_PILOT_WALLETS → comma-separated creator classic addresses allowed when enabled
 *
 * Batch 2 wires this into x402 routes. Batch 3 flips env on Vercel for VERT's wallet.
 * Do not put facilitator names in UI copy.
 */

const CLASSIC = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

/** Truthy: "1", "true", "yes", "on" (case-insensitive). Everything else (incl. unset) = off. */
export function parseX402Enabled(raw: string | undefined): boolean {
  if (raw == null) return false;
  const v = String(raw).trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

/** Parse allowlist; invalid entries dropped. Empty → nobody allowed even if enabled. */
export function parsePilotWallets(raw: string | undefined): Set<string> {
  return new Set(
    String(raw || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => CLASSIC.test(s)),
  );
}

export type PilotStatus = {
  /** Kill switch: false by default. */
  enabled: boolean;
  /** Creator wallets allowed to accept agent pay when enabled. */
  allowlist: string[];
};

/** Read current process env (call-time). Safe defaults when unset. */
export function readPilotStatus(
  enabledRaw: string | undefined = process.env.X402_ENABLED,
  walletsRaw: string | undefined = process.env.X402_PILOT_WALLETS,
): PilotStatus {
  const allowlist = [...parsePilotWallets(walletsRaw)].sort();
  return {
    enabled: parseX402Enabled(enabledRaw),
    allowlist,
  };
}

/**
 * Whether a creator wallet may accept agent pay right now.
 * Requires enabled AND wallet on allowlist. Fails closed.
 */
export function isPilotCreatorAllowed(
  creatorWallet: string | null | undefined,
  status: PilotStatus = readPilotStatus(),
): boolean {
  if (!status.enabled) return false;
  if (!creatorWallet || !CLASSIC.test(creatorWallet)) return false;
  return status.allowlist.includes(creatorWallet);
}

/** Stable reason codes for Batch 2 routes / tests. */
export type PilotDenyReason = 'pilot_off' | 'not_allowlisted' | 'invalid_wallet';

export function pilotDenyReason(
  creatorWallet: string | null | undefined,
  status: PilotStatus = readPilotStatus(),
): PilotDenyReason | null {
  if (!status.enabled) return 'pilot_off';
  if (!creatorWallet || !CLASSIC.test(creatorWallet)) return 'invalid_wallet';
  if (!status.allowlist.includes(creatorWallet)) return 'not_allowlisted';
  return null;
}
