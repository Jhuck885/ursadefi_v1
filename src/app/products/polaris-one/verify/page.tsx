import type { Metadata } from 'next';
import { headers } from 'next/headers';
import PolarisHeader from '@/components/polaris/PolarisHeader';
import ReceiptVerifierClient from '@/components/polaris/ReceiptVerifierClient';
import { POLARIS_ROBOTS_META, polarisBreadcrumbLdJson, polarisVerifyToolLdJson } from '@/lib/polaris/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const polarisHost = h.get('x-polaris-host') === '1';
  const canonicalUrl = polarisHost ? 'https://polarisone.xyz/verify' : '/products/polaris-one/verify';
  return {
    title: { absolute: 'Verify Ed25519 Receipt | PolarisOne' },
    description:
      'Public zero-auth cryptographic verifier for PolarisOne 22-field Ed25519 payout receipts across SAP, NetSuite, Salesforce, AP invoice, and payment rail gates.',
    applicationName: 'PolarisOne',
    robots: POLARIS_ROBOTS_META,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      type: 'website',
      siteName: 'PolarisOne',
      title: 'Verify Ed25519 Receipt | PolarisOne',
      description: 'Public zero-auth cryptographic verifier for PolarisOne Ed25519 receipts.',
      url: canonicalUrl,
    },
    twitter: {
      card: 'summary',
      title: 'Verify Ed25519 Receipt | PolarisOne',
      description: 'Public zero-auth cryptographic verifier for PolarisOne Ed25519 receipts.',
    },
  };
}

export default async function PolarisVerifyPage() {
  const h = await headers();
  const polarisHost = h.get('x-polaris-host') === '1';
  const homePath = polarisHost ? '/' : '/products/polaris-one';
  const selfPath = polarisHost ? '/verify' : '/products/polaris-one/verify';

  return (
    <div className="po-root">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: polarisBreadcrumbLdJson(polarisHost, [
            { name: 'PolarisOne', path: homePath },
            { name: 'Verify Receipt', path: selfPath },
          ]),
        }}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: polarisVerifyToolLdJson(polarisHost) }} />
      <PolarisHeader polarisHost={polarisHost} active="verify" statusLabel="PUBLIC RECEIPT VERIFIER · ED25519" />
      <p className="po-strip" role="note">
        CRYPTOGRAPHIC AUDIT · VERIFY ANY POLARIS ONE RECEIPT SIGNATURE WITHOUT AN ACCOUNT OR FUNDS CUSTODY
      </p>

      <main className="po-sub-main">
        <div className="po-sub-hero">
          <p className="po-micro po-amber">POLARIS ONE · PUBLIC PROOF VERIFICATION</p>
          <h1 className="po-wp-title" style={{ marginTop: 6 }}>
            Verify an Ed25519 Agent Execution Receipt
          </h1>
          <p className="po-help" style={{ maxWidth: 820, fontSize: 15 }}>
            Confirm offline or via <span className="po-mono">POST /api/v1/polaris/receipts/verify</span> that a Polaris
            One verdict was signed by a trusted key, matches the exact amount and payout destination, and has not expired.
          </p>
        </div>

        <ReceiptVerifierClient />
      </main>

      <footer className="po-foot">
        <div className="po-foot-row">
          <strong>A product of Ursa Holdings</strong>
          <p>Polaris One does not hold funds or access customer ERP credentials during public receipt verification.</p>
        </div>
        <p className="po-foot-micro">Public keys served at GET /api/v1/polaris/keys/&#123;keyId&#125;.</p>
      </footer>
    </div>
  );
}
