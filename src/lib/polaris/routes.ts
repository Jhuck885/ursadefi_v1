export type PolarisLinks = {
  home: string;
  whitepaper: string;
  verify: string;
  compare: string;
  trust: string;
  pilot: string;
  syncDoc: string;
};

/** Returns clean domain-native routes on polarisone.xyz and prefixed product paths on ursadefi.com. */
export function polarisLinks(polarisHost: boolean): PolarisLinks {
  const prefix = polarisHost ? '' : '/products/polaris-one';
  const home = polarisHost ? '/' : '/products/polaris-one';
  const whitepaper = `${prefix}/whitepaper`;
  return {
    home,
    whitepaper,
    verify: `${prefix}/verify`,
    compare: `${prefix}/compare`,
    trust: `${prefix}/trust`,
    pilot: `${home}#pilot-request`,
    syncDoc: `${whitepaper}#4-polaris-sync-keeping-a-polaris-one-integration-current`,
  };
}
