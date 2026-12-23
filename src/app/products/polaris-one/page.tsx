import type { Metadata } from 'next';
import PilotRequestForm from '@/components/polaris/PilotRequestForm';
import PolarisWorkbench from '@/components/polaris/PolarisWorkbench';
import { PILOT, POLARIS_META, POLARIS_PATH, polarisLdJson } from '@/lib/products';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { absolute: POLARIS_META.title },
  description: POLARIS_META.description,
  applicationName: 'Polaris One',
  alternates: { canonical: POLARIS_PATH },
  openGraph: {
    title: POLARIS_META.title,
    description: POLARIS_META.description,
    url: POLARIS_PATH,
    siteName: 'Polaris One',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: POLARIS_META.title,
    description: POLARIS_META.description,
  },
};

export default function PolarisOnePage() {
  return (
    <div className="po-root">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: polarisLdJson() }} />
      <header className="po-top">
        <a className="po-brand" href="/products/polaris-one" aria-label="Polaris One">
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <rect width="24" height="24" fill="#F5F5F3" />
            <path d="M12 3.5 14.2 9.2H20.2L15.4 12.7 17.2 18.6 12 15.2 6.8 18.6 8.6 12.7 3.8 9.2H9.8Z" fill="#000000" />
          </svg>
          <span className="po-word">POLARIS ONE</span>
        </a>
        <div className="po-pills">
          <span className="po-pill-status">
            <span className="po-dot" aria-hidden="true" />
            Verification API · v1
          </span>
          <span className="po-pill-demo">Demo sandbox</span>
        </div>
      </header>
      <p className="po-strip" role="note">
        Demo sandbox. Scenarios use sample fixtures. Results shown here are not production verdicts.
      </p>
      <div className="po-frame">
        <h1>Polaris One verifies AI agentic transactions and invoices before execution—approving or escalating to a human.</h1>
        <p className="po-frame-meta po-mono">Polaris-VLM (Gemma 4 · Apache 2.0) → Policy Gate → Signed verdict</p>
      </div>
      <main>
        <PolarisWorkbench />
      </main>
      <section id="self-maintaining-integration" className="po-sync" aria-labelledby="polaris-sync-title">
        <div className="po-sync-inner">
          <p className="po-micro">Self-maintaining integration</p>
          <h2 id="polaris-sync-title" className="po-title">
            polaris-sync
          </h2>
          <p className="po-sync-lead">
            Polaris One publishes a versioned OpenAPI document and MCP changelog. Customer repositories can pin that
            schema and review a draft pull request when the pin changes.
          </p>
          <div className="po-sync-card">
            <ul className="po-sync-list">
              <li>
                Changelog: <span className="po-mono">GET /api/v1/polaris/changelog</span>. Responses include{' '}
                <span className="po-mono">X-Polaris-Schema-Version</span> and{' '}
                <span className="po-mono">X-Polaris-OpenAPI-Hash</span>.
              </li>
              <li>
                Customer-hosted <span className="po-mono">polaris-sync</span> CLI and GitHub Action detect schema drift,
                scan Polaris call sites in the customer repository, regenerate contract types, and open a draft pull
                request.
              </li>
              <li>Polaris One does not receive customer source code. The Action does not merge the pull request.</li>
            </ul>
          </div>
        </div>
      </section>
      <section id="pilot-request" className="po-pilot" aria-labelledby="pilot-request-title">
        <div className="po-pilot-inner">
          <p className="po-micro">Shadow-mode pilot</p>
          <h2 id="pilot-request-title" className="po-title">
            {PILOT.label}
          </h2>
          <p className="po-pilot-lead">{PILOT.body}</p>
          <PilotRequestForm />
        </div>
      </section>
      <footer className="po-foot">
        <div className="po-foot-row">
          <strong>A product of Ursa Holdings</strong>
          <p>Polaris One and Ursa Invoice are separate products from Ursa Holdings. Neither operates, funds, or guarantees the other.</p>
        </div>
        <p className="po-foot-micro">Verdicts are advice. Your own rules decide execution.</p>
      </footer>
    </div>
  );
}
