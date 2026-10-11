import 'server-only';
import { isValidClassicAddress } from 'xrpl';

/** ADMIN_WALLETS: comma-separated classic addresses. Unset, empty or invalid entries -> nobody is admin. */
export function adminWallets(raw: string | undefined = process.env.ADMIN_WALLETS): Set<string> {
  return new Set(
    String(raw || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => isValidClassicAddress(s)),
  );
}

/** Fails closed: false for no wallet, unset env, or a wallet not on the list. */
export function isAdminWallet(wallet: string | null | undefined): boolean {
  if (!wallet) return false;
  return adminWallets().has(wallet);
}
