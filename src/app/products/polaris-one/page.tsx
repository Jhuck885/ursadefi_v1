import type { Metadata } from 'next';
import PilotRequestForm from '@/components/polaris/PilotRequestForm';
import PolarisWorkbench from '@/components/polaris/PolarisWorkbench';
import { POLARIS_SCHEMA_VERSION } from '@/lib/polaris/changelog';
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

const TRUST_PILLARS = [
  {
    kicker: '01 · OWN YOUR VLM',
    title: 'Google Gemma 4 · Apache 2.0',
    body: 'Fine-tuned open weights deployable in your VPC or cloud GPU. Zero Meta or PRC-origin model dependencies.',
  },
  {
    kicker: '02 · ENTERPRISE COVERAGE',
    title: 'SAP · Salesforce · AP · Agents',
    body: 'Scans visual screenshots, PDFs, and tool-call claims across ERP payouts, CRM refunds, and browser agents.',
  },
  {
    kicker: '03 · SELF-MAINTAINING API',
    title: 'polaris-sync + Human Flywheel',
    body: 'Publishes versioned OpenAPI/MCP drift webhooks and learns from human escalation decisions with zero-false-approve gating.',
  },
  {
    kicker: '04 · SPLIT-PLANE SECURITY',
    title: 'Encrypted Blobs + Off-Cloud KMS',
    body: 'Client-side AES-GCM evidence isolated from key custody plus Ed25519-signed verdicts and single-use jti locks.',
  },
] as const;

export default function PolarisOnePage() {
  return (
    <div className="po-root">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: polarisLdJson() }} />
      <header className="po-top">
        <a className="po-brand" href="/products/polaris-one" aria-label="Polaris One">
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <rect width="24" height="24" fill="#fb8b1e" />
            <path d="M12 3.5 14.2 9.2H20.2L15.4 12.7 17.2 18.6 12 15.2 6.8 18.6 8.6 12.7 3.8 9.2H9.8Z" fill="#000000" />
          </svg>
          <span className="po-word">POLARIS ONE</span>
        </a>
        <div className="po-pills">
          <span className="po-pill-status">
            <span className="po-dot" aria-hidden="true" />
            GEMMA 4 VLM · SCHEMA {POLARIS_SCHEMA_VERSION}
          </span>
          <span className="po-pill-demo">TERMINAL SANDBOX</span>
        </div>
      </header>
      <p className="po-strip" role="note">
        LIVE FIREWALL SANDBOX · AI AGENTIC TRANSACTION VERIFICATION · SAP · SALESFORCE · AP · BROWSER AGENTS · VERDICTS ARE ADVICE
      </p>

      <section className="po-hero" aria-labelledby="polaris-hero-title">
        <div className="po-hero-inner">
          <div className="po-hero-copy">
            <p className="po-micro po-amber">PRE-EXECUTION AI AGENT GUARDRAIL</p>
            <h1 id="polaris-hero-title">Verify AI agentic transactions before money or ERP state moves.</h1>
            <p className="po-hero-lead">
              Polaris One inspects screenshots, invoices, and agent tool-call payloads with your own Google Gemma 4 VLM
              and deterministic policy rules—returning signed <span className="po-mono">PASS</span>,{' '}
              <span className="po-mono">FAIL</span>, or human-routed <span className="po-mono">ESCALATE</span> verdicts.
            </p>
            <div className="po-hero-ctas">
              <a className="po-cta-primary" href="#workbench">
                Launch Live Terminal
              </a>
              <a className="po-cta-secondary" href="#pilot-request">
                Request Shadow-Mode Pilot
              </a>
              <a className="po-cta-link" href="/polaris-openapi.json">
                OpenAPI / MCP Spec
              </a>
            </div>
          </div>
          <div className="po-pillars" aria-label="Platform architecture">
            {TRUST_PILLARS.map((pillar) => (
              <div key={pillar.kicker} className="po-pillar">
                <p className="po-micro po-amber">{pillar.kicker}</p>
                <h2 className="po-pillar-title">{pillar.title}</h2>
                <p className="po-pillar-body">{pillar.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div id="workbench" className="po-frame">
        <span className="po-micro po-amber">INTERACTIVE VERIFICATION TERMINAL</span>
        <p className="po-frame-meta po-mono">Polaris-VLM (Gemma 4 · Apache 2.0) → Policy Gate → Human Escalation Queue</p>
      </div>

      <main>
        <PolarisWorkbench />
      </main>

      <section id="self-maintaining-integration" className="po-sync" aria-labelledby="polaris-sync-title">
        <div className="po-sync-inner">
          <p className="po-micro po-amber">Self-maintaining integration</p>
          <h2 id="polaris-sync-title" className="po-title">
            polaris-sync
          </h2>
          <p className="po-sync-lead">
            Polaris One publishes a versioned OpenAPI document and MCP changelog. Customer repositories and agents pin
            that schema and open a draft pull request automatically when the contract evolves.
          </p>
          <div className="po-sync-card">
            <ul className="po-sync-list">
              <li>
                Changelog: <span className="po-mono">GET /api/v1/polaris/changelog</span>. Responses emit{' '}
                <span className="po-mono">X-Polaris-Schema-Version</span> and{' '}
                <span className="po-mono">X-Polaris-OpenAPI-Hash</span>.
              </li>
              <li>
                Customer-hosted <span className="po-mono">polaris-sync</span> CLI and GitHub Action detect schema drift,
                regenerate types, and open a draft pull request without sending customer source code to Polaris One.
              </li>
              <li>
                Hands-off resume: agents poll <span className="po-mono">GET /api/v1/polaris/escalations/&#123;caseId&#125;</span>{' '}
                (or MCP <span className="po-mono">polaris_get_escalation_status</span>) to proceed or abort after human review.
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section id="pilot-request" className="po-pilot" aria-labelledby="pilot-request-title">
        <div className="po-pilot-inner">
          <p className="po-micro po-amber">Shadow-mode pilot</p>
          <h2 id="pilot-request-title" className="po-title">
            {PILOT.label}
          </h2>
          <p className="po-pilot-lead">{PILOT.body}</p>
          <PilotRequestForm />
        </div>
      </section>

      <footer className="po-foot">
        <div className="po-foot-row">
          <strong>Polaris One · A product of Ursa Holdings</strong>
          <p>Polaris One and Ursa Invoice are separate products from Ursa Holdings. Neither operates, funds, or guarantees the other.</p>
        </div>
        <p className="po-foot-micro">Verdicts are advice. Your own rules decide execution.</p>
      </footer>
    </div>
  );
}
