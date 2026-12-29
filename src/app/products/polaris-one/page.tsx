import type { Metadata } from 'next';
import { headers } from 'next/headers';
import PilotRequestForm from '@/components/polaris/PilotRequestForm';
import PolarisHeader from '@/components/polaris/PolarisHeader';
import PolarisWorkbench from '@/components/polaris/PolarisWorkbench';
import { polarisLinks } from '@/lib/polaris/routes';
import { PILOT, POLARIS_META, POLARIS_PATH, polarisLdJson } from '@/lib/products';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const polarisHost = h.get('x-polaris-host') === '1';
  const canonicalUrl = polarisHost ? 'https://polarisone.xyz/' : POLARIS_PATH;
  return {
    title: { absolute: POLARIS_META.title },
    description: POLARIS_META.description,
    applicationName: 'Polaris One',
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title: POLARIS_META.title,
      description: POLARIS_META.description,
      url: canonicalUrl,
      siteName: 'Polaris One',
      type: 'website',
    },
    twitter: {
      card: 'summary',
      title: POLARIS_META.title,
      description: POLARIS_META.description,
    },
  };
}

const TRUST_PILLARS = [
  {
    kicker: '01 · SERVER-BOUND POLICY (LIVE)',
    title: 'L1 Deterministic Gate',
    body: 'Vendor & Payout Match, PO & Line-Item Math, Duplicate Check, and Spend Cap enforced server-side. Inline overrides are rejected.',
  },
  {
    kicker: '02 · 3-OF-3 AI CONSENSUS (LIVE)',
    title: 'Three Distinct Model Families',
    body: 'Uploaded PDFs screen across anthropic/claude-haiku-5.5, openai/gpt-5-mini, and google/gemini-3-flash. Disagreement fails closed.',
  },
  {
    kicker: '03 · CRYPTOGRAPHIC PROOF (LIVE)',
    title: 'Ed25519 Signed Receipts',
    body: 'Every verdict returns a 22-field Ed25519-signed receipt (600 s TTL, single-use jti) verifiable offline via GET /api/v1/polaris/keys/{keyId}.',
  },
  {
    kicker: '04 · CUSTOM VLM (LIVE · GEMMA 4)',
    title: 'Gemma 4 E4B QLoRA · Apache 2.0',
    body: 'Self-hosted Apache 2.0 Gemma 4 VLM scanning SAP, Salesforce, and payment screenshots with human escalation (40/40 synthetic holdout, 0 false approvals; 24/24 external blind invoices: 8/8 clean, 8/8 injection, 8/8 spoof).',
  },
] as const;

export default async function PolarisOnePage() {
  const h = await headers();
  const polarisHost = h.get('x-polaris-host') === '1';
  const links = polarisLinks(polarisHost);

  return (
    <div className="po-root">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: polarisLdJson() }} />
      <PolarisHeader polarisHost={polarisHost} active="terminal" />
      <p className="po-strip" role="note">
        Demo sandbox. Scenarios use sample fixtures. Results shown here are not production verdicts.
      </p>

      <section className="po-hero" aria-labelledby="polaris-hero-title">
        <div className="po-hero-inner">
          <div className="po-hero-copy">
            <p className="po-micro po-amber">POLARIS ONE · VERIFICATION API · V1</p>
            <h1 id="polaris-hero-title">Polaris One checks an invoice against the buyer&apos;s policy before an AI agent pays it.</h1>
            <p className="po-hero-lead">
              PASS requires the policy checks and a 3-of-3 document screen to agree. Otherwise the verdict is FAIL or
              ESCALATE. Verdicts are advice. Your own rules decide payment.
            </p>
            <div className="po-hero-ctas">
              <a className="po-cta-primary" href="#workbench">
                Launch Live Sandbox
              </a>
              <a className="po-cta-secondary" href="#pilot-request">
                {PILOT.label}
              </a>
              <a className="po-cta-secondary" href={links.whitepaper}>
                Whitepaper &amp; Blog
              </a>
              <a className="po-cta-secondary" href={links.verify}>
                Verify Receipt
              </a>
              <a className="po-cta-link" href={links.compare}>
                Compare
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
        <span className="po-micro po-amber">LIVE SANDBOX</span>
        <p className="po-frame-meta po-mono">Input → Verify → Signed verdict</p>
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
                polaris-sync Stage 2 adds a live contract check that classifies drift as none, additive, or breaking,
                and signed schema-change webhooks that tenants manage themselves. A webhook is a hint only:
                polaris-sync re-verifies the live hashes before acting.
              </li>
              <li>
                Customer-hosted <span className="po-mono">polaris-sync</span> CLI and GitHub Action detect schema drift,
                scan Polaris call sites in the customer repository, regenerate contract types, and open a draft pull
                request. Polaris One does not receive customer source code. The Action does not merge the pull request.
              </li>
            </ul>
            <div className="po-hero-ctas">
              <a
                className="po-cta-secondary"
                href={links.syncDoc}
              >
                polaris-sync Architecture (Whitepaper §4) →
              </a>
              <a className="po-cta-link" href="/polaris-openapi.json">
                OpenAPI Spec
              </a>
              <a className="po-cta-link" href="/api/v1/polaris/sync/check">
                GET /api/v1/polaris/sync/check
              </a>
              <a className="po-cta-link" href="/api/v1/polaris/changelog">
                GET /api/v1/polaris/changelog
              </a>
            </div>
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
          <p>Autonomous execution governance &amp; cryptographic receipt verification.</p>
        </div>
        <p className="po-foot-micro">
          Verdicts are advice. Your own rules decide payment.{' '}
          <a className="po-link" href={links.trust}>
            Trust &amp; Security
          </a>
          {' · '}
          <a className="po-link" href="/.well-known/polaris-agent-card.json">
            Agent Card
          </a>
          {' · '}
          <a className="po-link" href="/polaris-openapi.json">
            OpenAPI
          </a>
          {!polarisHost ? (
            <>
              {' · '}
              <a className="po-link" href="/products">
                All Ursa Holdings Products
              </a>
            </>
          ) : null}
        </p>
      </footer>
    </div>
  );
}
