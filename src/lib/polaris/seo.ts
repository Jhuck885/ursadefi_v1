import type { Metadata } from 'next';
import { ldJson } from '@/lib/site-copy';
import { POLARIS_PATH } from '@/lib/products';

export const POLARIS_ORIGIN = 'https://polarisone.xyz';

export const POLARIS_SEO_TITLE = 'PolarisOne — Fail-Closed Payout Firewall for ERP, AP & AI Agents';
export const POLARIS_SEO_DESCRIPTION =
  'Like Cloudflare for payment rails. PolarisOne screens vendor PDFs and AI-agent payouts for swapped IBANs and visual prompt injections with Ed25519 receipts.';

export const POLARIS_ROBOTS_META: NonNullable<Metadata['robots']> = {
  index: true,
  follow: true,
  googleBot: {
    index: true,
    follow: true,
    'max-snippet': -1,
    'max-image-preview': 'large',
  },
};

export type PolarisFaqItem = {
  readonly q: string;
  readonly a: string;
  readonly ctaLabel: string;
  readonly ctaHref: string;
};

export const POLARIS_FAQS: readonly PolarisFaqItem[] = [
  {
    q: 'What is PolarisOne and how is it different from text-only AI guardrails?',
    a: 'Like Cloudflare in front of websites, PolarisOne sits in front of enterprise ERP, accounts payable (AP), and AI-agent payment rails—blocking tampered invoices, swapped IBANs, BEC bank-change fraud, and faint visual prompt injections before money moves. Unlike text-only guardrails that never inspect document pixels, Payout Guard combines a deterministic server-bound L1 policy engine with 3-of-3 PDF consensus and a self-hosted Apache 2.0 Google Gemma 4 E4B BF16 merged-LoRA vision model.',
    ctaLabel: 'Test the live zero-signup sandbox →',
    ctaHref: '#workbench',
  },
  {
    q: 'Does PolarisOne hold customer funds or require replacing SAP, NetSuite, or Bill.com?',
    a: 'No. PolarisOne never takes custody of funds and never requires a rip-and-replace ERP migration. Every verification returns a canonical 22-field Ed25519-signed receipt carrying a PASS, FAIL, or ESCALATE verdict as cryptographic advice—your existing ERP, treasury, or payment rail retains sole settlement authority.',
    ctaLabel: 'Request a read-only 14-day shadow pilot →',
    ctaHref: '#pilot-request',
  },
  {
    q: 'How does PolarisOne stop Business Email Compromise (BEC) and vendor bank-change fraud?',
    a: 'Vendor Bank-Change Lock computes canonical SHA-256 fingerprints across every vendor’s verified ACH/IBAN coordinates and currencies. Any payout referencing an unregistered bank coordinate fails closed immediately, and incoming vendor emails or names are screened with homoglyph normalization and edit-distance checks to catch lookalike BEC domains before disbursement.',
    ctaLabel: 'Run Vendor Bank-Change Lock in shadow mode →',
    ctaHref: '#pilot-request',
  },
  {
    q: 'What are PolarisOne’s verified accuracy and latency benchmarks?',
    a: 'Across committed SHA-256 evaluation artifacts using PolarisOne’s live native BF16 merged-LoRA Gemma 4 E4B checkpoint, Payout Guard scores 40/40 (100%) on the sealed 5-scenario holdout at 4.68 s p50 latency, and catches 20/20 spoofed claims (100%) and 20/20 visual prompt injections (100%) on 60 uncontaminated external blind invoices at 7.12 s p50—with 0 false approvals across all 100 combined cases.',
    ctaLabel: 'Read the Rev 4 whitepaper & benchmark artifacts →',
    ctaHref: '/whitepaper',
  },
  {
    q: 'How can finance teams deploy PolarisOne without writing custom SDK code?',
    a: 'With Zero-Code AP Firewall, each tenant receives a scoped invoice forwarding address paired with native Slack Block Kit and Microsoft Teams Adaptive Card review alerts. Controllers receive vendor, amount, destination, exact risk triggers, a 1-click Ed25519 verification link, and structured Approve/Block actions—plus 1-click SHA-256 Audit Vault exports and 14-day Executive Catch Reports.',
    ctaLabel: 'Book a 14-day Shadow-Mode Pilot →',
    ctaHref: '#pilot-request',
  },
  {
    q: 'How does Contract Guard prevent upstream API changes from breaking production payout pipelines?',
    a: 'Contract Guard pins three-way OpenAPI SHA-256 hashes across every response header, runs deterministic structural OpenAPI diffs, dispatches AES-256-GCM encrypted SSRF-protected HMAC webhooks, and lets the customer-hosted polaris-sync CLI open reviewable draft PRs locally—without PolarisOne ever receiving customer source code or auto-merging changes.',
    ctaLabel: 'Inspect Contract Guard & OpenAPI parity →',
    ctaHref: '#self-maintaining-integration',
  },
] as const;

export function polarisHomeLdJson(polarisHost: boolean): string {
  const origin = polarisHost ? POLARIS_ORIGIN : 'https://www.ursadefi.com';
  const pageUrl = polarisHost ? `${POLARIS_ORIGIN}/` : `${origin}${POLARIS_PATH}`;
  const iconUrl = `${origin}/polaris-icon-512.png`;

  return ldJson({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${POLARIS_ORIGIN}/#organization`,
        name: 'PolarisOne (Ursa Holdings)',
        url: POLARIS_ORIGIN,
        logo: iconUrl,
        email: 'pilots@polarisone.xyz',
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'enterprise sales and pilots',
          email: 'pilots@polarisone.xyz',
          availableLanguage: ['English'],
        },
        sameAs: [
          'https://github.com/Jhuck885/ursadefi_v1',
          'https://pypi.org/project/polaris-guard/',
          'https://www.npmjs.com/package/@polarisone/guard',
          'https://god.gw.postman.com/run-collection/44607616-3e789d1f-9982-48ca-b393-c32cc04636bb?action=collection%2Ffork&source=rip_markdown&collection-url=entityId%3D44607616-3e789d1f-9982-48ca-b393-c32cc04636bb%26entityType%3Dcollection%26workspaceId%3D4ab9f34c-0739-47fa-b589-10fd8be4a665',
        ],
      },
      {
        '@type': 'WebSite',
        '@id': `${POLARIS_ORIGIN}/#website`,
        url: POLARIS_ORIGIN,
        name: 'PolarisOne',
        description: POLARIS_SEO_DESCRIPTION,
        publisher: { '@id': `${POLARIS_ORIGIN}/#organization` },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${POLARIS_ORIGIN}/#software`,
        name: 'PolarisOne',
        url: pageUrl,
        applicationCategory: 'SecurityApplication',
        applicationSubCategory: 'Enterprise AP & AI-Agent Payout Verification Firewall',
        operatingSystem: 'Web, Cloud API, Python, TypeScript, MCP, A2A',
        description: POLARIS_SEO_DESCRIPTION,
        softwareVersion: '1.1.0',
        provider: { '@id': `${POLARIS_ORIGIN}/#organization` },
        featureList: [
          'Payout Guard: Server-bound L1 policy gate, 3-of-3 PDF consensus, and self-hosted Apache 2.0 Gemma 4 BF16 VLM',
          'Canonical 22-field Ed25519 signed receipts with 600-second TTL and single-use jti replay protection',
          'Contract Guard: Three-way OpenAPI SHA-256 pinning, structural diffing, signed SSRF-safe webhooks, and draft PRs',
          'Vendor Bank-Change Lock: SHA-256 ACH/IBAN masterfile fingerprinting and BEC lookalike domain detection',
          'Zero-Code AP Firewall: Tenant invoice forwarding and Slack/Teams review alert cards',
          '1-Click Audit & Cyber-Insurance Evidence Vault with SHA-256 manifested proof bundles',
        ],
      },
      {
        '@type': 'FAQPage',
        '@id': `${pageUrl}#faq`,
        mainEntity: POLARIS_FAQS.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.a,
          },
        })),
      },
    ],
  });
}

export function polarisBreadcrumbLdJson(
  polarisHost: boolean,
  trail: readonly { name: string; path: string }[],
): string {
  const origin = polarisHost ? POLARIS_ORIGIN : 'https://www.ursadefi.com';
  return ldJson({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: `${origin}${item.path}`,
    })),
  });
}

export function polarisVerifyToolLdJson(polarisHost: boolean): string {
  const origin = polarisHost ? POLARIS_ORIGIN : 'https://www.ursadefi.com';
  const url = polarisHost ? `${POLARIS_ORIGIN}/verify` : `${origin}/products/polaris-one/verify`;
  return ldJson({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'PolarisOne Ed25519 Receipt Verifier',
    url,
    applicationCategory: 'SecurityApplication',
    operatingSystem: 'Any (Browser / REST API)',
    description:
      'Free public cryptographic verifier for 22-field Ed25519-signed PolarisOne payout verdicts, policy hashes, document hashes, and receipt expiry.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    provider: {
      '@type': 'Organization',
      name: 'PolarisOne (Ursa Holdings)',
      url: POLARIS_ORIGIN,
    },
  });
}
