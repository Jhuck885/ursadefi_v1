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

const CORE_ENGINES = [
  {
    kicker: 'ENGINE 01 · FAIL-CLOSED VERIFICATION (LIVE)',
    title: 'Multimodal Payout Guardrail + Ed25519 Receipts',
    body: 'Server-bound L1 policy caps, 3-of-3 PDF consensus, and a self-hosted Apache 2.0 Gemma 4 VLM (40/40 holdout; 24/24 unseen blind invoices, 0 false approvals) returning a 22-field Ed25519-signed receipt.',
    meta: 'L1 Policy · 3-of-3 PDF · Gemma 4 VLM · Ed25519',
  },
  {
    kicker: 'ENGINE 02 · SELF-MAINTAINING API (LIVE)',
    title: 'polaris-sync Contract Drift & VLM Lifecycle',
    body: 'Fail-closed OpenAPI SHA-256 headers, structural diffing (polaris-sync advise), signed webhooks, and customer-hosted draft PRs without sharing source code—plus daily VLM health & flywheel maintenance.',
    meta: 'OpenAPI SHA-256 · Drift Advisor · Draft PRs · Daily Watchdog',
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
            <p className="po-micro po-amber">POLARIS ONE · TWO ENGINES IN ONE PLATFORM</p>
            <h1 id="polaris-hero-title">Verify every payout fail-closed—and keep your API self-maintaining.</h1>
            <p className="po-hero-lead">
              Pre-payout multimodal verification (deterministic policy + 3-of-3 PDF consensus + Apache 2.0 Gemma 4 VLM
              → signed Ed25519 receipt) paired with polaris-sync zero-drift contract checks. Verdicts are advice; your
              own rules decide payment.
            </p>
            <div className="po-hero-ctas">
              <a className="po-cta-primary" href="#workbench">
                Launch Live Sandbox
              </a>
              <a className="po-cta-secondary" href="#pilot-request">
                {PILOT.label}
              </a>
            </div>
            <p className="po-sdk-strip po-mono">
              <span>pip install polaris-guard</span>
              <span aria-hidden="true">·</span>
              <span>npm install @polarisone/guard</span>
              <span aria-hidden="true">·</span>
              <a className="po-cta-link" href="/polaris-openapi.json">
                OpenAPI / MCP Spec
              </a>
            </p>
          </div>
          <div className="po-pillars po-pillars-engines" aria-label="Platform architecture">
            {CORE_ENGINES.map((engine) => (
              <div key={engine.kicker} className="po-pillar">
                <p className="po-micro po-amber">{engine.kicker}</p>
                <h2 className="po-pillar-title">{engine.title}</h2>
                <p className="po-pillar-body">{engine.body}</p>
                <p className="po-pillar-meta po-mono">{engine.meta}</p>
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
                Whitepaper §4: polaris-sync →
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
