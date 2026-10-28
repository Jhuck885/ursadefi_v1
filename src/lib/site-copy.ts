/**
 * Canonical public copy (SEO + GEO). Source: Ursa Invoice Positioning/Launch Drafts spec (2026-10-09),
 * section 4 and canonical sentences C1-C15, word for word; Q6 fee-asset line per SuperGrok PR #19 B1.
 * VERT confirmed the fee story (C7-C8) at 09:14 CT on 10/10/2026. SuperGrok CLEAR pending this pass.
 * Change a fact here first; the pages, FAQPage JSON-LD and meta all read from this file.
 * Fee percent strings come from PLATFORM_FEE_PERCENT_LABEL (SSOT in constants.ts).
 */
import { PLATFORM_FEE_PERCENT_LABEL, calcPlatformFee } from './constants';

export const SITE_URL = 'https://www.ursadefi.com';
export const X_PROFILE_URL = 'https://x.com/UrsaDeFi';

const FEE = PLATFORM_FEE_PERCENT_LABEL;
/** FAQ example: fee on a $100 service amount (derived from PLATFORM_FEE_RATE). */
const EXAMPLE_SUBTOTAL = 100;
const EXAMPLE_FEE = calcPlatformFee(EXAMPLE_SUBTOTAL);
const EXAMPLE_FEE_USD = EXAMPLE_FEE.toFixed(2);
const EXAMPLE_TOTAL_USD = (EXAMPLE_SUBTOTAL + EXAMPLE_FEE).toFixed(2);

export const C = {
  C1: 'Ursa Invoice is an invoicing app on the XRP Ledger.',
  C2: 'Ursa Invoice is for small businesses and freelancers who want to bill clients in US dollars and get paid on the XRP Ledger.',
  C3: "You sign in with Xaman, the XRPL wallet app, so there's no password.",
  C4: 'RLUSD is the default settlement asset, and USDC and XRP are also supported.',
  C5: `The platform fee is ${FEE} of the service amount, rounded to the cent, with no minimum fee.`,
  C6: 'Invoices start at $25 of service amount.',
  C7: `Your client pays the invoice total, which is the service amount plus the ${FEE} fee.`,
  C8: `After your client pays, you send the ${FEE} fee to Ursa Invoice as a separate XRPL payment, signed in Xaman, in RLUSD (default) or XRP.`,
  C9: "Client payments go wallet to wallet on the XRP Ledger. You sign in Xaman. Ursa Invoice doesn't receive your keys.",
  C12: 'If your client pays in XRP, the XRP amount is based on a live XRP/USD price.',
  C13: 'To receive RLUSD or USDC, your wallet needs a trust line for that token.',
  C15: "Ursa Invoice doesn't give tax or legal advice.",
};

export const META = {
  home: {
    title: 'Ursa Invoice: XRPL invoicing — bill in USD, settle in RLUSD',
    description:
      `Ursa Invoice is XRPL invoicing: bill in USD, settle in RLUSD. Also USDC or XRP. Use Xaman to sign in. ${FEE} fee, $25 invoice minimum.`,
  },
  faq: {
    title: 'Ursa Invoice FAQ: fees, Xaman sign-in and XRPL payments',
    description:
      `How Ursa Invoice works: sign in with Xaman, bill in US dollars & get paid on the XRP Ledger. ${FEE} fee with no minimum fee. Invoices start at $25.`,
  },
};

/** 4.1 How it works (three steps). */
export const HOW_IT_WORKS: { title: string; body: string }[] = [
  {
    title: 'Sign in and create an invoice.',
    body: "You sign in with Xaman, the XRPL wallet app, so there's no password. Bill in US dollars, with line items for the work. Invoices start at $25 of service amount.",
  },
  {
    title: 'Your client pays on the XRP Ledger.',
    body: `Your client pays by approving an XRPL payment in Xaman for the invoice total. RLUSD is the default settlement asset, and USDC and XRP are also supported. Ursa Invoice checks the XRP Ledger and marks the invoice paid automatically once the payment appears in a validated XRPL transaction. You can also mark an invoice paid by hand; the ${FEE} fee is still due either way.`,
  },
  {
    title: `Settle the ${FEE} fee.`,
    body: `After your client pays, you send the ${FEE} fee to Ursa Invoice as a separate XRPL payment, signed in Xaman, in RLUSD (default) or XRP. The platform fee is ${FEE} of the service amount, rounded to the cent, with no minimum fee.`,
  },
];

/** 4.2 FAQ. `lead` is the answer-first canonical sentence; `rest` follows it. */
export const FAQ: { q: string; lead: string; rest: string }[] = [
  {
    q: 'What is Ursa Invoice?',
    lead: 'Ursa Invoice is an invoicing app on the XRP Ledger.',
    rest: "Ursa Invoice is for small businesses and freelancers who want to bill clients in US dollars and get paid on the XRP Ledger. You sign in with Xaman, the XRPL wallet app, so there's no password. RLUSD is the default settlement asset, and USDC and XRP are also supported.",
  },
  {
    q: 'Who is Ursa Invoice for?',
    lead: 'Ursa Invoice is for small businesses and freelancers who want to bill clients in US dollars and get paid on the XRP Ledger.',
    rest: 'You create the invoice in US dollars, with line items for the work, and your client pays on the XRP Ledger.',
  },
  {
    q: 'How do I sign in to Ursa Invoice?',
    lead: "You sign in with Xaman, the XRPL wallet app, so there's no password.",
    rest: 'Every Ursa Invoice sign request shows up in Xaman, where you approve or decline it. Read the amount, the asset and the destination before you approve.',
  },
  {
    q: 'Which assets can I get paid in?',
    lead: 'RLUSD is the default settlement asset, and USDC and XRP are also supported.',
    rest: 'To receive RLUSD or USDC, your wallet needs a trust line for that token. If your client pays in XRP, the XRP amount is based on a live XRP/USD price.',
  },
  {
    q: 'How much does Ursa Invoice cost?',
    lead: `The platform fee is ${FEE} of the service amount, rounded to the cent, with no minimum fee.`,
    rest: `Invoices start at $25 of service amount. For example, on a $${EXAMPLE_SUBTOTAL} service amount the fee is $${EXAMPLE_FEE_USD}.`,
  },
  {
    q: `Who pays the ${FEE} fee?`,
    lead: `Your client pays the invoice total, which is the service amount plus the ${FEE} fee.`,
    rest: `After your client pays, you send the ${FEE} fee to Ursa Invoice as a separate XRPL payment, signed in Xaman, in RLUSD (default) or XRP. For example, on a $${EXAMPLE_SUBTOTAL} service amount your client pays $${EXAMPLE_TOTAL_USD}, and you then send the $${EXAMPLE_FEE_USD} fee. You pay the fee in RLUSD (the default) or in XRP at the live price; USDC is not accepted for the fee.`,
  },
  {
    q: 'Is there a minimum invoice amount?',
    lead: 'Invoices start at $25 of service amount.',
    rest: 'The minimum is checked on the service amount, before the fee. There is no minimum fee.',
  },
  {
    q: 'Does Ursa Invoice hold my funds?',
    lead: 'Client payments go wallet to wallet on the XRP Ledger.',
    rest: "Your client's payment is sent to the wallet address on your invoice. You sign in Xaman. Ursa Invoice doesn't receive your keys.",
  },
  {
    q: 'How does my client pay an invoice?',
    lead: 'Your client pays by approving an XRPL payment in Xaman for the invoice total.',
    // Q9 filled from the pay-page behavior (PR #18).
    rest: 'They can pay in RLUSD, USDC or XRP; RLUSD is the default. The amount and the destination come from the stored invoice, not from anything the payer types. You send your client the private pay link for the invoice; it opens a page that shows the invoice and a button to pay in Xaman. The link is private, so share it only with your client.',
  },
  {
    q: 'How does Ursa Invoice know an invoice is paid?',
    lead: `Ursa Invoice checks the XRP Ledger and marks the invoice paid automatically once the payment appears in a validated XRPL transaction. You can also mark an invoice paid by hand; the ${FEE} fee is still due either way.`,
    rest: 'A payment is counted only once it appears in a validated ledger transaction.',
  },
  {
    q: 'If my client pays in XRP, how much XRP do they send?',
    lead: 'If your client pays in XRP, the XRP amount is based on a live XRP/USD price.',
    rest: 'The invoice is priced in US dollars, and the XRP amount is worked out when the payment request is created. If no live price is available, Ursa Invoice refuses the XRP payment and suggests RLUSD or USDC.',
  },
  {
    q: 'Do I need a trust line?',
    lead: 'To receive RLUSD or USDC, your wallet needs a trust line for that token.',
    rest: 'XRP needs no trust line. RLUSD and USDC are issued tokens on the XRP Ledger, so your wallet has to hold a trust line before it can receive them.',
  },
  {
    q: 'Can I try Ursa Invoice before I sign in?',
    lead: 'You can try Ursa Invoice in a demo first, and demo data never reaches the database.',
    rest: 'Each demo gets its own demo wallet id, so no two visitors share data.',
  },
  {
    q: 'Can my client pay from an exchange like Kraken?',
    lead: 'Yes: each invoice has its own XRPL destination tag for exchange payments.',
    rest: `Paying with Xaman (scanning the QR code or tapping Pay) needs no tag, because the app adds it automatically; the tag is only for exchanges or other wallets. RLUSD is recommended for exchange payments: your client withdraws RLUSD on the XRP Ledger network, pastes the receiving address, enters the destination tag exactly and sends at least the amount shown. XRP sent with the destination tag is also accepted: Ursa Invoice values it at the XRP Ledger's on-ledger XRP/USD price at the moment the payment was validated, and it must be worth at least the amount due. Ursa Invoice finds the payment by its destination tag, checks it against a validated XRPL transaction and marks the invoice paid automatically. Less than the amount due isn't counted as paid; paying more is accepted. The destination tag is required: it's how the payment is matched to the invoice. The ${FEE} fee is still owed either way.`,
  },
  {
    q: 'Does Ursa Invoice give tax advice?',
    lead: "Ursa Invoice doesn't give tax or legal advice.",
    rest: 'For questions about your own taxes, talk to a tax professional.',
  },
];

export const faqAnswer = (f: { lead: string; rest: string }) => `${f.lead} ${f.rest}`;

/** Site-wide JSON-LD: Organization, WebSite, SoftwareApplication (fee as an Offer). */
export function siteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: 'Ursa Invoice',
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/ursa-logo.png`,
        description: `${C.C1} ${C.C2}`,
        sameAs: [X_PROFILE_URL],
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: 'Ursa Invoice',
        description: META.home.description,
        publisher: { '@id': `${SITE_URL}/#organization` },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${SITE_URL}/#app`,
        name: 'Ursa Invoice',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        url: `${SITE_URL}/`,
        description: `${C.C1} ${C.C3} ${C.C4}`,
        offers: {
          '@type': 'Offer',
          name: 'Platform fee',
          description: `${C.C5} ${C.C6}`,
          priceCurrency: 'USD',
          eligibleTransactionVolume: {
            '@type': 'PriceSpecification',
            minPrice: 25,
            priceCurrency: 'USD',
          },
        },
        provider: { '@id': `${SITE_URL}/#organization` },
      },
    ],
  };
}

export function faqJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    '@id': `${SITE_URL}/faq#faq`,
    url: `${SITE_URL}/faq`,
    mainEntity: FAQ.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: faqAnswer(f) },
    })),
  };
}

/** Serialize JSON-LD safely for a <script> tag (no "</script>" breakout). */
export const ldJson = (o: unknown) => JSON.stringify(o).replace(/</g, '\\u003c');
