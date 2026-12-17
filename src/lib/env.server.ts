import 'server-only';
import { parseXrplNetwork, type XrplNetwork } from './xrpl-network';

/**
 * Server-only typed env reader. Values are read lazily at call time and fail closed
 * with a clear error, so importing this module never breaks `next build`.
 * Error messages name the variable, never its value.
 */
export class MissingEnvError extends Error {
  constructor(name: string, detail = 'is not set') {
    super(`[env] ${name} ${detail}`);
    this.name = 'MissingEnvError';
  }
}

function required(name: string): string {
  const v = process.env[name];
  if (!v || !v.trim()) throw new MissingEnvError(name);
  return v.trim();
}

export const serverEnv = {
  sessionSecret(): string {
    const v = required('SESSION_SECRET');
    if (v.length < 32) throw new MissingEnvError('SESSION_SECRET', 'must be at least 32 characters');
    return v;
  },
  supabaseUrl(): string {
    const v = required('SUPABASE_URL');
    // Local Batch 2 e2e: PostgREST on loopback is http. Allowed only when XRPL is testnet
    // and VERCEL_ENV is not production (same guard shape as effectiveRlusdIssuer).
    const localHttp =
      /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(v) &&
      process.env.VERCEL_ENV !== 'production' &&
      (() => {
        try {
          return parseXrplNetwork(process.env.XRPL_NETWORK) === 'testnet';
        } catch {
          return false;
        }
      })();
    if (!/^https:\/\//.test(v) && !localHttp) {
      throw new MissingEnvError('SUPABASE_URL', 'must be an https URL');
    }
    return v;
  },
  supabaseSecretKey: () => required('SUPABASE_SECRET_KEY'),
  xummApiKey: () => required('XUMM_API_KEY'),
  xummApiSecret: () => required('XUMM_API_SECRET'),
  platformFeeReceiver(): string {
    const v = required('PLATFORM_FEE_RECEIVER');
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(v)) {
      throw new MissingEnvError('PLATFORM_FEE_RECEIVER', 'is not a valid XRPL classic address');
    }
    return v;
  },
  /** Comma-separated list of exact origins, e.g. "https://www.ursadefi.com,https://ursadefi.com". */
  appOrigins(): string[] {
    const list = required('APP_ORIGINS')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean);
    if (list.length === 0) throw new MissingEnvError('APP_ORIGINS', 'has no origins');
    return list;
  },
  xrplNetwork(): XrplNetwork {
    return parseXrplNetwork(process.env.XRPL_NETWORK);
  },
  /** Hostnames of this deployment (VERCEL_URL, VERCEL_BRANCH_URL); used only on Preview. */
  vercelHosts(): string[] {
    return [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
      .map((h) => (h || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '').toLowerCase())
      .filter(Boolean);
  },
  vercelEnv(): string | undefined {
    return process.env.VERCEL_ENV;
  },
  /** Optional native USD processor (Stripe Checkout for Card / Apple Pay / ACH). */
  stripeSecretKey(): string {
    return required('STRIPE_SECRET_KEY');
  },
  stripeWebhookSecret(): string {
    return required('STRIPE_WEBHOOK_SECRET');
  },
  isStripeConfigured(): boolean {
    return Boolean(process.env.STRIPE_SECRET_KEY?.trim() && process.env.STRIPE_WEBHOOK_SECRET?.trim());
  },
  /** Optional fallback watch-only BTC XPUB/ZPUB for native Bitcoin settlement. */
  btcXpub(): string | null {
    const v = process.env.BTC_XPUB?.trim();
    return v || null;
  },
  btcMinConfirmations(): number {
    const n = Number(process.env.BTC_MIN_CONFIRMATIONS ?? 1);
    return Number.isInteger(n) && n >= 1 && n <= 6 ? n : 1;
  },
  /** Opt-in XLS-56 atomic Batch fee splitting on Xaman pay-invoice payloads. */
  xrplBatchEnabled(): boolean {
    return process.env.XRPL_BATCH_ENABLED === 'true';
  },
};
