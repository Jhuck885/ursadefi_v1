/**
 * Single source of truth for which XRPL network the app targets.
 * Server code reads XRPL_NETWORK; client components read NEXT_PUBLIC_XRPL_NETWORK
 * (Next.js only inlines NEXT_PUBLIC_* into the browser bundle). Both default to mainnet.
 *
 * RLUSD testnet issuer: see RLUSD_TESTNET_ISSUER / effectiveRlusdIssuer().
 */
export type XrplNetwork = 'mainnet' | 'testnet';

export interface XrplNetworkConfig {
  network: XrplNetwork;
  nodeUrl: string;
  /** JSON-RPC over https, for server-side `tx` lookups. */
  rpcUrl: string;
  explorerBase: string;
  label: string;
}

const CONFIGS: Record<XrplNetwork, XrplNetworkConfig> = {
  mainnet: {
    network: 'mainnet',
    nodeUrl: 'wss://xrplcluster.com',
    rpcUrl: 'https://xrplcluster.com',
    explorerBase: 'https://bithomp.com/explorer',
    label: 'XRPL Mainnet',
  },
  testnet: {
    network: 'testnet',
    // Ripple altnet RPC times out from many hosts; xrpl-labs is the reachable public testnet JSON-RPC.
    nodeUrl: 'wss://testnet.xrpl-labs.com',
    rpcUrl: 'https://testnet.xrpl-labs.com/',
    explorerBase: 'https://test.bithomp.com/explorer',
    label: 'XRPL Testnet',
  },
};

export function parseXrplNetwork(value: string | undefined | null): XrplNetwork {
  const v = (value ?? '').trim().toLowerCase();
  if (v === '' || v === 'mainnet') return 'mainnet';
  if (v === 'testnet') return 'testnet';
  throw new Error(`Invalid XRPL_NETWORK "${value}" (expected "mainnet" or "testnet")`);
}


/**
 * Testnet-only server behavior (labeled issuer override, labs RPC) is allowed only when
 * VERCEL_ENV is set and is not "production", AND XRPL_NETWORK=testnet.
 * Fail closed when VERCEL_ENV is unset — a mis-set XRPL_NETWORK alone must not flip prod hosts.
 */
export function isNonProdTestnetEnv(
  vercelEnv: string | undefined | null = typeof process !== 'undefined' ? process.env.VERCEL_ENV : undefined,
  xrplNetwork: string | undefined | null = typeof process !== 'undefined' ? process.env.XRPL_NETWORK : undefined,
): boolean {
  const ve = (vercelEnv ?? '').trim();
  if (!ve || ve === 'production') return false;
  try {
    return parseXrplNetwork(xrplNetwork) === 'testnet';
  } catch {
    return false;
  }
}

export function getXrplNetworkConfig(network: XrplNetwork = 'mainnet'): XrplNetworkConfig {
  return CONFIGS[network];
}

/** Server-side config. Testnet RPC only when isNonProdTestnetEnv(); else mainnet (fail closed). */
export function serverXrplNetwork(): XrplNetworkConfig {
  if (isNonProdTestnetEnv()) return getXrplNetworkConfig('testnet');
  // Still validate XRPL_NETWORK when set to a garbage value (throw), but map guarded-off testnet → mainnet.
  const raw = process.env.XRPL_NETWORK;
  const net = parseXrplNetwork(raw);
  if (net === 'testnet') return getXrplNetworkConfig('mainnet');
  return getXrplNetworkConfig(net);
}

/** Client-safe config, from NEXT_PUBLIC_XRPL_NETWORK (falls back to mainnet on bad values). */
export function publicXrplNetwork(): XrplNetworkConfig {
  try {
    return getXrplNetworkConfig(parseXrplNetwork(process.env.NEXT_PUBLIC_XRPL_NETWORK));
  } catch {
    return CONFIGS.mainnet;
  }
}

export function explorerAccountUrl(cfg: XrplNetworkConfig, address: string): string {
  return `${cfg.explorerBase}/${encodeURIComponent(address)}`;
}
