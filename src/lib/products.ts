/**
 * Public product pages: /products and /products/polaris-one.
 * Fee and audience lines for Ursa Invoice come from the canonical copy.
 * Polaris One v1 can return PASS only when the server policy and a 3-of-3
 * document screen agree. Otherwise the verdict is FAIL or ESCALATE.
 */
import { MIN_INVOICE_AMOUNT_USD, PLATFORM_FEE_PERCENT_LABEL } from './constants';
import { C, SITE_URL, ldJson } from './site-copy';

export const HOLDINGS = 'Ursa Holdings';
export const PRODUCTS_PATH = '/products';
export const POLARIS_PATH = '/products/polaris-one';

export const PRODUCTS_META = {
  title: 'Products | Ursa Holdings',
  description:
    'Products from Ursa Holdings: Polaris One, a visual & policy verification firewall for AI agentic transactions across ERP, CRM, and payments, and Ursa Invoice, XRPL invoicing.',
} as const;

export const POLARIS_META = {
  title: 'Polaris One | Ursa Holdings',
  description:
    'Polaris One scans AI agentic transactions and documents with its own Gemma 4 VLM + deterministic policy rules to approve (PASS), block (FAIL), or escalate to a human (ESCALATE).',
} as const;

/** Cleared separation line: two products, one company, no cross-guarantee. */
export const ATTRIBUTION =
  'Polaris One and Ursa Invoice are separate products from Ursa Holdings. Neither operates, funds, or guarantees the other.';

export const POLARIS_CARD = {
  name: 'Polaris One',
  href: POLARIS_PATH,
  kicker: 'Featured',
  lead: 'An AI agentic transaction verification & monitoring firewall for enterprise ERP, CRM, and AP teams.',
  points: [
    'Powered by Polaris-VLM (Google Gemma 4 · Apache 2.0) + deterministic policy rules.',
    'PASS clears execution. FAIL blocks tampering/injections. ESCALATE routes to a human reviewer.',
    'Self-maintaining API: polaris-sync schema drift checks + human-feedback training flywheel.',
  ],
  note: 'Works alongside SAP, Salesforce, procurement, and payment agents in Shadow Monitor or Enforce Gate mode.',
} as const;

export const INVOICE_CARD = {
  name: 'Ursa Invoice',
  href: '/',
  kicker: 'Invoicing',
  lead: C.C1,
  audience: C.C2,
  facts: [
    `The platform fee is a ${PLATFORM_FEE_PERCENT_LABEL} flat fee of the service amount, rounded to the cent, with no minimum fee.`,
    `Invoices start at $${MIN_INVOICE_AMOUNT_USD} of service amount.`,
    'Clients pay in RLUSD or XRP. RLUSD is the default.',
  ],
} as const;

export const PILOT = {
  label: 'Request a Shadow-Mode Pilot',
  title: 'Run it beside the process you already have.',
  body: 'In a shadow-mode pilot, Polaris One reviews invoices beside your current process. It does not approve payment. A person on your team still decides.',
} as const;

export const PILOT_HREF = `${POLARIS_PATH}#pilot-request`;

export function productsJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${SITE_URL}${PRODUCTS_PATH}#webpage`,
    url: `${SITE_URL}${PRODUCTS_PATH}`,
    name: PRODUCTS_META.title,
    description: PRODUCTS_META.description,
    publisher: { '@type': 'Organization', name: HOLDINGS, url: `${SITE_URL}/` },
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Polaris One',
          url: `${SITE_URL}${POLARIS_PATH}`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Ursa Invoice',
          url: `${SITE_URL}/`,
        },
      ],
    },
  };
}

export function polarisJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${SITE_URL}${POLARIS_PATH}#webpage`,
    url: `${SITE_URL}${POLARIS_PATH}`,
    name: POLARIS_META.title,
    description: POLARIS_META.description,
    isPartOf: { '@type': 'WebSite', name: HOLDINGS, url: `${SITE_URL}/` },
    publisher: { '@type': 'Organization', name: HOLDINGS, url: `${SITE_URL}/` },
    about: {
      '@type': 'SoftwareApplication',
      name: 'Polaris One',
      applicationCategory: 'BusinessApplication',
      description: POLARIS_META.description,
      provider: { '@type': 'Organization', name: HOLDINGS },
    },
  };
}

export const productsLdJson = () => ldJson(productsJsonLd());
export const polarisLdJson = () => ldJson(polarisJsonLd());
