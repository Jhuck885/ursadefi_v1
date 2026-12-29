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
  {
    kicker: '05 · SELF-MAINTAINING API (LIVE · POLARIS-SYNC)',
    title: 'Zero-Drift Contract Sync & Advise',
    body: 'Fail-closed schema-header checks, structural OpenAPI diffing (polaris-sync advise), signed drift webhooks, and customer-hosted draft PRs—without Polaris One ever receiving your source code.',
  },
  {
    kicker: '06 · AUTONOMOUS LIFECYCLE (LIVE)',
    title: 'Self-Maintaining VLM & Flywheel',
    body: 'Scheduled daily health watchdog, encrypted split-KEK snapshot rotation, and human-escalation flywheel tracking behind a zero-false-approval release gate.',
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
            <p className="po-micro po-amber">POLARIS ONE · VERIFICATION + SELF-MAINTAINING API · V1</p>
            <h1 id="polaris-hero-title">Polaris One verifies every payout fail-closed—and keeps your API integration self-maintaining.</h1>
            <p className="po-hero-lead">
              Two production engines in one platform: pre-payout multimodal verification (deterministic policy + 3-of-3
              PDF consensus + Apache 2.0 Gemma 4 VLM → signed Ed25519 receipt) paired with polaris-sync contract drift
              detection, structural OpenAPI diffing, and automated draft-PR maintenance. Verdicts are advice; your own
              rules decide payment.
            </p>
            <div className="po-hero-ctas">
              <a className="po-cta-primary" href="#workbench">
                Launch Live Sandbox
              </a>
              <a className="po-cta-secondary" href="#pilot-request">
                {PILOT.label}
              </a>
              <a className="po-cta-secondary" href="#self-maintaining-integration">
                Self-Maintaining Sync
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
          <p className="po-micro po-amber">Engine 02 · Self-maintaining API &amp; model lifecycle</p>
          <h2 id="polaris-sync-title" className="po-title">
            polaris-sync
          </h2>
          <p className="po-sync-lead">
            Most security APIs silently break customer integrations when contracts evolve. Polaris One ships with a
            built-in self-maintaining integration engine: pinned OpenAPI SHA-256 verification, structural drift
            classification, migration advice, and customer-hosted draft PRs.
          </p>
          <div className="po-sync-card">
            <ul className="po-sync-list">
              <li>
                <strong>Fail-closed contract headers:</strong> Every response emits{' '}
                <span className="po-mono">X-Polaris-Schema-Version</span> and{' '}
                <span className="po-mono">X-Polaris-OpenAPI-Hash</span> backed by{' '}
                <span className="po-mono">GET /api/v1/polaris/changelog</span>. The adapter pre-flights mutating calls
                and halts before execution on breaking drift.
              </li>
              <li>
                <strong>Structural diff &amp; Drift Advisor:</strong>{' '}
                <span className="po-mono">POST /api/v1/polaris/sync/advise</span> and{' '}
                <span className="po-mono">polaris-sync advise</span> run deterministic OpenAPI diffs to classify drift
                as none, additive, or breaking alongside signed, SSRF-protected webhooks that re-verify live hashes
                before acting.
              </li>
              <li>
                <strong>Zero customer source code shared:</strong> Customer-hosted{' '}
                <span className="po-mono">polaris-sync</span> CLI and GitHub Action scan call sites locally, regenerate
                contract types, and open a reviewable draft pull request (never auto-merged).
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
