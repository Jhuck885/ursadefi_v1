/**
 * Public product pages: /products and /products/polaris-one.
 * Fee and audience lines for Ursa Invoice come from the canonical copy.
 * Polaris One v1 can return PASS only when the server policy and a 3-of-3
 * document screen agree. Otherwise the verdict is FAIL or ESCALATE.
 */
import { MIN_INVOICE_AMOUNT_USD, PLATFORM_FEE_PERCENT_LABEL } from './constants';
import { C, SITE_URL, X_PROFILE_URL, ldJson } from './site-copy';

export const HOLDINGS = 'Ursa Holdings';
export const PRODUCTS_PATH = '/products';
export const POLARIS_PATH = '/products/polaris-one';

export const PRODUCTS_META = {
  title: 'Products | Ursa Holdings',
  description:
    'Products from Ursa Holdings: Polaris One, an invoice verification gate for enterprise AP teams, and Ursa Invoice, XRPL invoicing for small businesses and freelancers.',
} as const;

export const POLARIS_META = {
  title: 'Polaris One | Ursa Holdings',
  description:
    'Polaris One checks an invoice against the buyer policy before an agent pays it. PASS requires the policy checks and a 3-of-3 document screen to agree. Otherwise the verdict is FAIL or ESCALATE.',
} as const;

/** Cleared separation line: two products, one company, no cross-guarantee. */
export const ATTRIBUTION =
  'Polaris One and Ursa Invoice are separate products from Ursa Holdings. Neither operates, funds, or guarantees the other.';

export const POLARIS_CARD = {
  name: 'Polaris One',
  href: POLARIS_PATH,
  kicker: 'Featured',
  lead: 'An invoice verification gate for enterprise accounts payable and finance teams.',
  points: [
    'PASS only when policy checks and a 3-of-3 document screen agree.',
    'FAIL names the line. ESCALATE routes the invoice to a person.',
    'Verdicts are advice. Your own rules decide payment.',
  ],
  note: 'Connections to procurement, ERP, and payment systems are part of a pilot conversation. Those systems are not named here, and their marks are not shown.',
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

export const PILOT_SUBJECT = 'Shadow-Mode Pilot request — Polaris One';

export const PILOT_BODY = [
  'Hello Ursa Holdings,',
  '',
  'I would like to request a shadow-mode pilot of Polaris One for our accounts payable team.',
  '',
  'Company:',
  'Name:',
  'Role:',
  'Work email:',
  '',
  `Sent from ${SITE_URL}${PRODUCTS_PATH}`,
].join('\n');

export function pilotMailto(): string {
  return `mailto:?subject=${encodeURIComponent(PILOT_SUBJECT)}&body=${encodeURIComponent(PILOT_BODY)}`;
}

export const PILOT_PUBLIC_CONTACT = X_PROFILE_URL;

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
