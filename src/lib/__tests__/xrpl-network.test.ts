import { describe, it, expect, afterEach } from 'vitest';
import { parseXrplNetwork, getXrplNetworkConfig, serverXrplNetwork, publicXrplNetwork, explorerAccountUrl } from '../xrpl-network';

const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; });

describe('xrpl-network', () => {
  it('defaults to mainnet', () => {
    expect(parseXrplNetwork(undefined)).toBe('mainnet');
    delete process.env.XRPL_NETWORK;
    expect(serverXrplNetwork().nodeUrl).toBe('wss://xrplcluster.com');
  });
  it('mainnet config', () => {
    const c = getXrplNetworkConfig('mainnet');
    expect(c.label).toBe('XRPL Mainnet');
    expect(explorerAccountUrl(c, 'rABC')).toBe('https://bithomp.com/explorer/rABC');
  });
  it('testnet config', () => {
    process.env.XRPL_NETWORK = 'testnet';
    const c = serverXrplNetwork();
    // Public Ripple altnet RPC times out from many hosts; xrpl-labs is the reachable testnet node.
    expect(c.nodeUrl).toBe('wss://testnet.xrpl-labs.com');
    expect(c.rpcUrl).toBe('https://testnet.xrpl-labs.com/');
    expect(c.explorerBase).toBe('https://test.bithomp.com/explorer');
    expect(c.label).toBe('XRPL Testnet');
  });
  it('rejects invalid server value, public falls back to mainnet', () => {
    process.env.XRPL_NETWORK = 'devnet';
    expect(() => serverXrplNetwork()).toThrow(/XRPL_NETWORK/);
    process.env.NEXT_PUBLIC_XRPL_NETWORK = 'devnet';
    expect(publicXrplNetwork().network).toBe('mainnet');
  });
});
