/**
 * Public product pages: /products and /products/polaris-one.
 * Fee and audience lines for Ursa Invoice come from the canonical copy.
 * Polaris One publishes no scores. Stage 2 held-out results are not sealed yet.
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
    'Polaris One is an invoice verification gate for enterprise AP and finance teams. It returns FAIL or ESCALATE only, never PASS (PASS = 0), so a person always decides payment.',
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
    'Returns FAIL or ESCALATE only.',
    'Never PASS. PASS = 0.',
    'A person always decides payment.',
  ],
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

export const VERDICTS = [
  {
    id: 'fail',
    word: 'FAIL',
    tone: 'fail' as const,
    body: 'Something on the invoice does not hold. The verdict carries exact line-level proof from the document.',
  },
  {
    id: 'escalate',
    word: 'ESCALATE',
    tone: 'escalate' as const,
    body: 'The check is ambiguous. It goes to a human reviewer. A person should look before anyone pays.',
  },
  {
    id: 'pass',
    word: 'PASS',
    tone: 'none' as const,
    body: 'Not a verdict this product can give. PASS = 0. Polaris One does not issue an all-clear.',
  },
] as const;

export type VerdictTone = (typeof VERDICTS)[number]['tone'];

export const HOW_STEPS: { title: string; body: string }[] = [
  {
    title: 'Mismatched-family multi-model verification.',
    body: 'Separate model families read the invoice. The check does not rest on a single model\'s reading of the document.',
  },
  {
    title: 'Deterministic line-level code checks.',
    body: 'Totals, due dates, currency, and the buyer are checked in code, alongside the model reading.',
  },
  {
    title: 'Every FAIL carries the proof.',
    body: 'A FAIL names the exact line-level problem on the invoice. It does not stop at a bare reject.',
  },
  {
    title: 'Anything ambiguous escalates.',
    body: 'If the check cannot settle the invoice, the verdict is ESCALATE. A human reviewer takes it, and a person decides payment.',
  },
];

/** Line-level reasons a FAIL can name. Not sample results. */
export const FAIL_PROOF = [
  'Wrong total',
  'Wrong due date',
  'Wrong currency',
  'Wrong buyer',
  'Not an invoice: Purchase Order, Packing Slip, Credit Memo, or Draft/Void',
] as const;

export const NOT_A_FIT = [
  'Not a payment decision. A person on your team decides whether to pay.',
  'Not a payee, bank-account, or sanctions check.',
  'It does not hold or move money.',
  'Not invoice-capture or accounting software.',
] as const;

export const INTEGRATIONS = {
  title: 'Integrations',
  body: 'Polaris One is meant to sit where an accounts payable team already holds and releases supplier invoices. Connections to procurement, ERP, and payment systems are part of a pilot conversation. Those systems are not named here, and their marks are not shown.',
} as const;

export const EVIDENCE = {
  title: 'Held-out results, when they are sealed',
  body: 'Stage 1 is wrapping up. A Stage 2 held-out audit is next. This section is reserved for those results. No scores are published here until the audit is sealed.',
  slots: [
    { label: 'Stage 1', note: 'Wrapping up. No score on this page.' },
    { label: 'Stage 2', note: 'Held-out audit is next. No score on this page.' },
    { label: 'Published scores', note: 'None until the audit is sealed.' },
  ],
} as const;

export const PILOT = {
  label: 'Request a Shadow-Mode Pilot',
  title: 'Run it beside the process you already have.',
  body: 'In a shadow-mode pilot, Polaris One reviews invoices beside your current process. It does not approve payment. A person on your team still decides.',
} as const;

/** Subject line for the pilot mailto. The repo has no public inbox address. */
export const PILOT_SUBJECT = 'Shadow-Mode Pilot request — Polaris One';

/**
 * Body for the pilot mailto. Same convention as invoice share: the visitor's
 * mail app opens with subject and body filled in, and no recipient is stored here.
 */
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
  `Sent from ${SITE_URL}${POLARIS_PATH}`,
].join('\n');

/** `mailto:?subject=&body=` — the same shape as the invoice share link. */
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
    isPartOf: { '@type': 'WebSite', name: 'Ursa Invoice', url: `${SITE_URL}/` },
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
