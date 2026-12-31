import type { Metadata } from 'next';
import { headers } from 'next/headers';
import HeroDemoModal from '@/components/polaris/HeroDemoModal';
import PilotRequestForm from '@/components/polaris/PilotRequestForm';
import PolarisHeader from '@/components/polaris/PolarisHeader';
import PolarisLogo from '@/components/polaris/PolarisLogo';
import PolarisWorkbench from '@/components/polaris/PolarisWorkbench';
import SdkInstallStrip from '@/components/polaris/SdkInstallStrip';
import { polarisLinks } from '@/lib/polaris/routes';
import {
  POLARIS_FAQS,
  POLARIS_ROBOTS_META,
  POLARIS_SEO_DESCRIPTION,
  POLARIS_SEO_TITLE,
  polarisHomeLdJson,
} from '@/lib/polaris/seo';
import { PILOT, POLARIS_PATH } from '@/lib/products';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const polarisHost = h.get('x-polaris-host') === '1';
  const canonicalUrl = polarisHost ? 'https://polarisone.xyz/' : POLARIS_PATH;
  const iconUrl = polarisHost ? 'https://polarisone.xyz/polaris-icon-512.png' : '/polaris-icon-512.png';
  return {
    title: { absolute: POLARIS_SEO_TITLE },
    description: POLARIS_SEO_DESCRIPTION,
    applicationName: 'PolarisOne',
    robots: POLARIS_ROBOTS_META,
    alternates: { canonical: canonicalUrl },
    icons: {
      icon: [
        { url: '/polaris-icon.svg?v=2', type: 'image/svg+xml' },
        { url: '/polaris-icon-32.png?v=2', type: 'image/png', sizes: '32x32' },
        { url: '/polaris-favicon.ico?v=2', sizes: 'any' },
      ],
      shortcut: '/polaris-favicon.ico?v=2',
      apple: '/polaris-apple-touch-icon.png?v=2',
    },
    openGraph: {
      title: POLARIS_SEO_TITLE,
      description: POLARIS_SEO_DESCRIPTION,
      url: canonicalUrl,
      siteName: 'PolarisOne',
      type: 'website',
      images: [{ url: iconUrl, width: 512, height: 512, alt: 'PolarisOne logo' }],
    },
    twitter: {
      card: 'summary',
      title: POLARIS_SEO_TITLE,
      description: POLARIS_SEO_DESCRIPTION,
      images: [iconUrl],
    },
  };
}

const CORE_ENGINES = [
  {
    index: '01',
    kicker: 'PAYOUT GUARD · LIVE',
    title: 'Multimodal Payout Verification + Ed25519 Receipts',
    body: 'Server-bound L1 policy caps, 3-of-3 PDF consensus, and a self-hosted Apache 2.0 Gemma 4 BF16 VLM inspecting pixels directly—returning a canonical 22-field Ed25519-signed receipt.',
    meta: 'L1 Policy · 3-of-3 PDF · Gemma 4 BF16 VLM · Ed25519',
  },
  {
    index: '02',
    kicker: 'CONTRACT GUARD · LIVE',
    title: 'Zero-Drift API Contracts & Autonomous VLM Watchdog',
    body: 'Fail-closed OpenAPI SHA-256 headers, structural diffing, signed SSRF-safe webhooks, and customer-hosted draft PRs via the polaris-sync CLI without sharing source code—plus daily VLM health maintenance.',
    meta: 'OpenAPI SHA-256 · Drift Advisor · Draft PRs · Daily Watchdog',
  },
] as const;

const EXPANSION_PILLARS = [
  {
    index: '01',
    badge: 'CORE ENGINE LIVE',
    title: 'Vendor Bank-Change Lock',
    body: 'Cryptographically fingerprints every vendor’s verified ACH/IBAN coordinates and flags first-time routing changes or lookalike sender domains before disbursement.',
  },
  {
    index: '02',
    badge: 'SHADOW PILOT READY',
    title: 'Zero-Code AP Firewall',
    body: 'Forward vendor PDFs or connect ERP webhooks with zero SDK code—PolarisOne screens every invoice and routes FAIL/ESCALATE alerts straight to Slack, Teams, or email.',
  },
  {
    index: '03',
    badge: 'EXPORT CLI LIVE',
    title: 'Audit & Cyber-Insurance Vault',
    body: 'Packages signed Ed25519 receipts, policy hashes, document hashes, and human sign-offs into 1-click SHA-256 manifested proof bundles for SOX, SOC 2, and cyber insurers.',
  },
] as const;

const BENCHMARKS = [
  {
    value: '40 / 40',
    accent: false,
    label: 'Sealed 5-scenario holdout',
    sub: '100% exact · BF16 merged · p50 4.68s',
  },
  {
    value: '60 unseen',
    accent: false,
    label: 'External blind invoices',
    sub: '20/20 spoof · 20/20 inject · p50 7.12s',
  },
  {
    value: '0',
    accent: true,
    label: 'False approvals',
    sub: 'Fail-closed across all 100 eval cases',
  },
  {
    value: '22-field',
    accent: false,
    label: 'Ed25519 receipts',
    sub: '600s TTL · single-use jti · offline verifiable',
  },
] as const;

const SYNC_COLUMNS = [
  {
    index: '01',
    title: 'Fail-closed contract headers',
    body: (
      <>
        Every response emits <span className="po-mono">X-Polaris-Schema-Version</span> and{' '}
        <span className="po-mono">X-Polaris-OpenAPI-Hash</span> backed by{' '}
        <span className="po-mono">GET /api/v1/polaris/changelog</span>. The adapter pre-flights mutating calls and halts
        before execution on breaking drift.
      </>
    ),
  },
  {
    index: '02',
    title: 'Structural diff & Drift Advisor',
    body: (
      <>
        <span className="po-mono">POST /api/v1/polaris/sync/advise</span> and the{' '}
        <span className="po-mono">polaris-sync</span> CLI run deterministic OpenAPI diffs to classify drift as none,
        additive, or breaking alongside signed, SSRF-protected webhooks that re-verify live hashes.
      </>
    ),
  },
  {
    index: '03',
    title: 'Zero customer source code shared',
    body: (
      <>
        Customer-hosted <span className="po-mono">polaris-sync</span> CLI and GitHub Action scan call sites locally,
        regenerate contract types, and open a reviewable draft pull request—never auto-merged and never exfiltrating
        your repo.
      </>
    ),
  },
] as const;

export default async function PolarisOnePage() {
  const h = await headers();
  const polarisHost = h.get('x-polaris-host') === '1';
  const links = polarisLinks(polarisHost);

  return (
    <div className="po-root">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: polarisHomeLdJson(polarisHost) }} />
      <PolarisHeader polarisHost={polarisHost} active="terminal" />
      <p className="po-strip" role="note">
        Demo sandbox — scenarios use sample fixtures. Results shown here are not production verdicts.
      </p>

      <div className="po-shell">
        <section className="po-hero" aria-labelledby="polaris-hero-title">
          <div className="po-hero-top">
            <div className="po-hero-copy">
              <p className="po-kicker">
                <span className="po-kicker-idx">01</span>
                <span>POLARISONE · PAYOUT GUARD + CONTRACT GUARD</span>
              </p>
              <h1 id="polaris-hero-title">Verify every payout fail-closed. Lock every contract against drift.</h1>
            </div>

            <div className="po-hero-aside">
              <p className="po-hero-lead">
                Like Cloudflare in front of websites, PolarisOne sits in front of your ERP, AP, and AI-agent payment
                rails—blocking tampered invoices, swapped IBANs, and visual prompt injections before money moves,
                without replacing your ERP or touching your funds. Payout Guard + Contract Guard in one fail-closed
                platform. Verdicts are advice; your own rules decide payment.
              </p>
              <div className="po-hero-ctas">
                <a className="po-cta-primary" href="#workbench">
                  Launch Live Sandbox
                </a>
                <HeroDemoModal />
                <a className="po-cta-secondary" href="#pilot-request">
                  {PILOT.label}
                </a>
              </div>
            </div>
          </div>

          <div className="po-sdk-bar">
            <SdkInstallStrip />
          </div>

          <div className="po-col-grid-2" aria-label="Platform architecture">
            {CORE_ENGINES.map((engine) => (
              <div key={engine.index} className="po-col-cell">
                <div>
                  <p className="po-kicker">
                    <span className="po-kicker-idx">{engine.index}</span>
                    <span>{engine.kicker}</span>
                  </p>
                  <h2 className="po-pillar-title">{engine.title}</h2>
                  <p className="po-pillar-body">{engine.body}</p>
                </div>
                <p className="po-pillar-meta po-mono">{engine.meta}</p>
              </div>
            ))}
          </div>

          <div className="po-metrics-grid" aria-label="Verified evaluation benchmarks">
            {BENCHMARKS.map((item) => (
              <div key={item.label} className="po-metric-cell">
                <span className={`po-metric-val${item.accent ? ' po-metric-val-accent' : ''}`}>{item.value}</span>
                <span className="po-metric-label">{item.label}</span>
                <span className="po-metric-sub">{item.sub}</span>
              </div>
            ))}
          </div>
        </section>

        <div id="workbench" className="po-frame">
          <span className="po-kicker">
            <span className="po-kicker-idx">02</span>
            <span>LIVE SANDBOX</span>
          </span>
          <p className="po-frame-meta po-mono">Input → Verify → Signed Ed25519 verdict</p>
        </div>

        <main className="po-sandbox-wrap">
          <PolarisWorkbench />
        </main>

        <section id="enterprise-firewall" className="po-sync" aria-labelledby="enterprise-firewall-title">
          <div className="po-sync-head">
            <div>
              <p className="po-kicker">
                <span className="po-kicker-idx">03</span>
                <span>CFO &amp; AP PROTECTION MODULES</span>
              </p>
              <h2 id="enterprise-firewall-title" className="po-section-h2">
                Built for finance teams, not just SDKs
              </h2>
            </div>
            <p className="po-sync-lead">
              Built directly on top of Payout Guard’s L1 policy engine, Gemma 4 VLM, and Ed25519 receipt ledger so
              controllers, auditors, and cyber insurers can deploy protection without a multi-quarter ERP rewrite.
            </p>
          </div>

          <div className="po-col-grid-3">
            {EXPANSION_PILLARS.map((col) => (
              <div key={col.index} className="po-sync-col">
                <span className="po-kicker-idx po-mono" style={{ fontSize: 11 }}>
                  {col.index} · {col.badge}
                </span>
                <h3>{col.title}</h3>
                <p>{col.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="self-maintaining-integration" className="po-sync" aria-labelledby="polaris-sync-title">
          <div className="po-sync-head">
            <div>
              <p className="po-kicker">
                <span className="po-kicker-idx">04</span>
                <span>SELF-MAINTAINING API &amp; MODEL LIFECYCLE</span>
              </p>
              <h2 id="polaris-sync-title" className="po-section-h2">
                Contract Guard
              </h2>
            </div>
            <p className="po-sync-lead">
              Most security APIs silently break customer integrations when contracts evolve. Contract Guard (powered by
              the customer-hosted <span className="po-mono">polaris-sync</span> CLI) enforces pinned OpenAPI SHA-256
              verification, structural drift classification, signed webhooks, and reviewable draft PRs.
            </p>
          </div>

          <div className="po-col-grid-3">
            {SYNC_COLUMNS.map((col) => (
              <div key={col.index} className="po-sync-col">
                <span className="po-kicker-idx po-mono" style={{ fontSize: 11 }}>
                  {col.index}
                </span>
                <h3>{col.title}</h3>
                <p>{col.body}</p>
              </div>
            ))}
          </div>

          <div className="po-sync-bar">
            <a className="po-cta-secondary" href={links.syncDoc}>
              Whitepaper §4: Contract Guard →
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
        </section>

        <section id="faq" className="po-sync" aria-labelledby="polaris-faq-title">
          <div className="po-sync-head">
            <div>
              <p className="po-kicker">
                <span className="po-kicker-idx">05</span>
                <span>FREQUENTLY ASKED QUESTIONS</span>
              </p>
              <h2 id="polaris-faq-title" className="po-section-h2">
                Architecture, custody &amp; enterprise rollout
              </h2>
            </div>
            <p className="po-sync-lead">
              Direct answers for CFOs, controllers, CISOs, and agent engineers evaluating PolarisOne before a read-only
              14-day Shadow-Mode Pilot.
            </p>
          </div>

          <div className="po-faq-list">
            {POLARIS_FAQS.map((item) => (
              <details key={item.q} className="po-faq-item">
                <summary className="po-faq-q">
                  <span>{item.q}</span>
                  <span className="po-faq-plus po-mono" aria-hidden="true">
                    +
                  </span>
                </summary>
                <div className="po-faq-a">
                  <p>{item.a}</p>
                  <a
                    className="po-link po-mono"
                    href={item.ctaHref === '/whitepaper' ? links.whitepaper : item.ctaHref}
                  >
                    {item.ctaLabel}
                  </a>
                </div>
              </details>
            ))}
          </div>
        </section>

        <section id="pilot-request" className="po-pilot" aria-labelledby="pilot-request-title">
          <div className="po-pilot-split">
            <div className="po-pilot-copy">
              <p className="po-kicker">
                <span className="po-kicker-idx">06</span>
                <span>SHADOW-MODE PILOT</span>
              </p>
              <h2 id="pilot-request-title" className="po-section-h2">
                {PILOT.label}
              </h2>
              <p className="po-pilot-lead">{PILOT.body}</p>
              <ul className="po-pilot-points">
                <li>Zero payment-rail write access or funds custody—runs purely read-only beside your stack.</li>
                <li>Test on historical invoices or 14 days of live traffic with signed Ed25519 receipts.</li>
                <li>
                  Direct engineering onboarding via{' '}
                  <a className="po-link" href="mailto:pilots@polarisone.xyz">
                    pilots@polarisone.xyz
                  </a>
                  .
                </li>
              </ul>
              <div className="po-hero-ctas" style={{ marginTop: 14 }}>
                <a
                  className="po-cta-secondary"
                  href="/whitepaper/PolarisOne-Sample-Catch-Report.pdf"
                  target="_blank"
                  rel="noreferrer"
                >
                  Sample Catch Report (PDF) →
                </a>
                <a
                  className="po-cta-link"
                  href="/whitepaper/PolarisOne-Security-Diligence-Pack.pdf"
                  target="_blank"
                  rel="noreferrer"
                >
                  CISO Security Pack (PDF)
                </a>
              </div>
            </div>

            <div className="po-pilot-panel">
              <PilotRequestForm />
            </div>
          </div>
        </section>
      </div>

      <footer className="po-foot">
        <div className="po-foot-grid">
          <div className="po-foot-col">
            <span className="po-brand">
              <PolarisLogo size={20} />
              <strong>PolarisOne</strong>
            </span>
            <p>
              Fail-closed multimodal payout verification and self-maintaining API integration. A product of Ursa
              Holdings.
            </p>
          </div>

          <div className="po-foot-col">
            <span className="po-foot-heading">Platform</span>
            <ul className="po-foot-links">
              <li>
                <a href="#workbench">Live Sandbox</a>
              </li>
              <li>
                <a href={links.verify}>Verify Receipt</a>
              </li>
              <li>
                <a href={links.compare}>Compare</a>
              </li>
              <li>
                <a href={links.trust}>Trust &amp; Security</a>
              </li>
              <li>
                <a href="#faq">FAQ</a>
              </li>
            </ul>
          </div>

          <div className="po-foot-col">
            <span className="po-foot-heading">Developers</span>
            <ul className="po-foot-links">
              <li>
                <a href={links.whitepaper}>Whitepaper (Rev 4)</a>
              </li>
              <li>
                <a href={links.syncDoc}>Contract Guard Spec</a>
              </li>
              <li>
                <a href="/polaris-openapi.json">OpenAPI / MCP Spec</a>
              </li>
              <li>
                <a href="/.well-known/polaris-agent-card.json">Agent Card</a>
              </li>
              <li>
                <a href="/llms.txt">LLMs Index (/llms.txt)</a>
              </li>
            </ul>
          </div>

          <div className="po-foot-col">
            <span className="po-foot-heading">SDKs &amp; Pilots</span>
            <ul className="po-foot-links">
              <li>
                <a href="https://pypi.org/project/polaris-guard/" target="_blank" rel="noreferrer">
                  PyPI · polaris-guard
                </a>
              </li>
              <li>
                <a href="https://www.npmjs.com/package/@polarisone/guard" target="_blank" rel="noreferrer">
                  npm · @polarisone/guard
                </a>
              </li>
              <li>
                <a href="#pilot-request">Request Pilot</a>
              </li>
              <li>
                <a href="mailto:pilots@polarisone.xyz">pilots@polarisone.xyz</a>
              </li>
              {!polarisHost ? (
                <li>
                  <a href="/products">All Ursa Holdings Products</a>
                </li>
              ) : null}
            </ul>
          </div>
        </div>

        <div className="po-foot-bottom">
          <span>Verdicts are advice. Your own rules decide payment.</span>
          <span className="po-mono">polarisone.xyz</span>
        </div>
      </footer>
    </div>
  );
}
