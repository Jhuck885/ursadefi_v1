/**
 * Single source of truth for which XRPL network the app targets.
 * Server code reads XRPL_NETWORK; client components read NEXT_PUBLIC_XRPL_NETWORK
 * (Next.js only inlines NEXT_PUBLIC_* into the browser bundle). Both default to mainnet.
 *
 * TODO: RLUSD/USDC issuers in src/lib/stablecoins.ts are MAINNET only.
 * Testnet issuers are not configured; testnet mode does not support stablecoin flows yet.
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
    nodeUrl: 'wss://s.altnet.rippletest.net:51233',
    rpcUrl: 'https://s.altnet.rippletest.net:51234',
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

export function getXrplNetworkConfig(network: XrplNetwork = 'mainnet'): XrplNetworkConfig {
  return CONFIGS[network];
}

/** Server-side config, from XRPL_NETWORK. */
export function serverXrplNetwork(): XrplNetworkConfig {
  return getXrplNetworkConfig(parseXrplNetwork(process.env.XRPL_NETWORK));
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
