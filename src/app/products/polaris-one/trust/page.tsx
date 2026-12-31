import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import PolarisHeader from '@/components/polaris/PolarisHeader';
import { polarisLinks } from '@/lib/polaris/routes';
import { POLARIS_ROBOTS_META, polarisBreadcrumbLdJson } from '@/lib/polaris/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const polarisHost = h.get('x-polaris-host') === '1';
  const canonicalUrl = polarisHost ? 'https://polarisone.xyz/trust' : '/products/polaris-one/trust';
  return {
    title: { absolute: 'Trust, Security & Compliance Controls | PolarisOne' },
    description:
      'How PolarisOne handles uploaded invoices and screenshots, subprocessors, Ed25519 cryptographic receipts, RLS isolation, and enterprise security controls.',
    applicationName: 'PolarisOne',
    robots: POLARIS_ROBOTS_META,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      type: 'website',
      siteName: 'PolarisOne',
      title: 'Trust, Security & Compliance Controls | PolarisOne',
      description:
        'Factual data-handling, subprocessor, cryptographic verification, and security posture for PolarisOne.',
      url: canonicalUrl,
    },
    twitter: {
      card: 'summary',
      title: 'Trust, Security & Compliance Controls | PolarisOne',
      description:
        'Factual data-handling, subprocessor, cryptographic verification, and security posture for PolarisOne.',
    },
  };
}

const SUBPROCESSORS = [
  {
    name: 'Vercel (Hosting & AI Gateway)',
    role: 'Web/API runtime and OIDC-authenticated routing for 3-of-3 PDF verification',
    data: 'API requests, transient PDF bytes routed to pinned consensus models (Anthropic claude-haiku-5.5, OpenAI gpt-5-mini, Google gemini-3-flash)',
    scope: 'Live (PDF Gate & Hosting)',
  },
  {
    name: 'Self-Hosted GPU Inference (Modal / VPC)',
    role: 'Runs Apache 2.0 Google Gemma 4 E4B native BF16 merged-LoRA (polaris-vlm-gemma4-e4b-bf16-lora) with split-plane ledger & AES-256-GCM evidence envelopes',
    data: 'Screenshot bytes & agent claim payload for visual verification (min_containers=0, 120s idle scaledown); fails closed to ESCALATE if unreachable',
    scope: 'Live (Agentic Vision Guard)',
  },
  {
    name: 'Supabase (Postgres)',
    role: 'Web API tenant policy store, signed receipt ledger, duplicate fingerprints, escalation metadata, pilot leads',
    data: 'Structured metadata, SHA-256 hashes, signed receipt JSON, and contact submissions (no raw PDF or raw screenshot blobs)',
    scope: 'Live (API Persistence)',
  },
  {
    name: 'Microsoft Azure (Optional Enterprise Adapters)',
    role: 'Optional Plane 1 PostgreSQL Flexible Server ledger & Plane 2 AES-256-GCM encrypted Blob Storage for isolated VLM deployments',
    data: 'Hash-chained metadata ledger and split-KEK encrypted evidence envelopes when configured via AZURE_POSTGRES_URL / AZURE_STORAGE_CONNECTION_STRING',
    scope: 'Implemented (Optional / Enterprise)',
  },
  {
    name: 'Resend (Optional)',
    role: 'Outbound notification email for Shadow-Mode Pilot requests when configured',
    data: 'Submitted company name, work email, volume band, and optional notes',
    scope: 'Optional (Pilot Alerts)',
  },
] as const;

export default async function PolarisTrustPage() {
  const h = await headers();
  const polarisHost = h.get('x-polaris-host') === '1';
  const links = polarisLinks(polarisHost);
  const homePath = polarisHost ? '/' : '/products/polaris-one';
  const selfPath = polarisHost ? '/trust' : '/products/polaris-one/trust';

  return (
    <div className="po-root">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: polarisBreadcrumbLdJson(polarisHost, [
            { name: 'PolarisOne', path: homePath },
            { name: 'Trust & Security', path: selfPath },
          ]),
        }}
      />
      <PolarisHeader
        polarisHost={polarisHost}
        active="trust"
        statusLabel="TRUST & SECURITY · FACTUAL POSTURE"
      />
      <p className="po-strip" role="note">
        VERIFICATION-ONLY GATE · ZERO FUNDS CUSTODY · LIVE CONTROLS SEPARATED FROM ENTERPRISE ROADMAP
      </p>

      <main className="po-sub-main">
        <div className="po-sub-hero">
          <p className="po-micro po-amber">POLARIS ONE · TRUST, PRIVACY &amp; SECURITY</p>
          <h1 className="po-wp-title" style={{ marginTop: 6 }}>
            How Polaris One handles documents, models, and cryptographic proof
          </h1>
          <p className="po-help" style={{ maxWidth: 880, fontSize: 15 }}>
            This page documents exactly what Polaris One runs in production today versus what is on our enterprise
            roadmap. Polaris One never holds funds, never holds payment-rail private keys, and never executes payments
            on your behalf. Verdicts are signed advice; your own systems decide whether to pay.
          </p>
          <div className="po-hero-ctas" style={{ marginTop: 14 }}>
            <a
              className="po-cta-primary"
              href="/whitepaper/PolarisOne-Security-Diligence-Pack.pdf"
              download="PolarisOne-Security-Diligence-Pack.pdf"
            >
              Download CISO Security Pack (PDF)
            </a>
            <a
              className="po-cta-secondary"
              href="/whitepaper/PolarisOne-Security-Diligence-Pack.pdf"
              target="_blank"
              rel="noreferrer"
            >
              View Security Pack
            </a>
            <a
              className="po-cta-link"
              href="/whitepaper/PolarisOne-Sample-Catch-Report.pdf"
              target="_blank"
              rel="noreferrer"
            >
              Sample 14-Day Catch Report (PDF) →
            </a>
          </div>
        </div>

        <div className="po-sub-grid" style={{ marginBottom: 20 }}>
          <section className="po-card" aria-labelledby="trust-data-heading">
            <div className="po-card-head">
              <h2 id="trust-data-heading" className="po-title">
                1. Data Handling &amp; Retention (Live)
              </h2>
              <span className="po-tag">Code-Verified</span>
            </div>
            <dl className="po-kv-list" style={{ marginTop: 10 }}>
              <div>
                <dt>AP PDF gate</dt>
                <dd>
                  Uploaded PDFs are processed transiently in memory to compute SHA-256 hashes and run 3-of-3 consensus.{' '}
                  <strong style={{ color: '#ffffff' }}>
                    Raw PDF bytes are not stored in our Postgres database.
                  </strong>
                </dd>
              </div>
              <div>
                <dt>VLM split-plane custody</dt>
                <dd>
                  The self-hosted Gemma 4 VLM service separates Plane 1 (hash-chained metadata ledger, zero plaintext
                  blobs) from Plane 2 (AES-256-GCM envelope-encrypted evidence under split-KEK shares), with optional
                  Azure Postgres &amp; Azure Blob adapters for enterprise tenants.
                </dd>
              </div>
              <div>
                <dt>Stored API ledger fields</dt>
                <dd>
                  Signed receipt JSON, document/evidence SHA-256 hashes (<span className="po-mono">invoice_hash</span>,{' '}
                  <span className="po-mono">evidence_sha256</span>), salted duplicate fingerprints, single-use{' '}
                  <span className="po-mono">jti</span> consume state, escalation queue metadata, and human review
                  resolutions.
                </dd>
              </div>
              <div>
                <dt>Public sandbox &amp; forms</dt>
                <dd>
                  Demo sessions are scoped by ephemeral <span className="po-mono">X-Polaris-Demo-Session</span> IDs.
                  Do not upload confidential production invoices to the public sandbox—use a Shadow-Mode Pilot instead.
                  Pilot/lead contact details are used solely for Polaris One follow-up and never sold.
                </dd>
              </div>
            </dl>
          </section>

          <section className="po-card" aria-labelledby="trust-controls-heading">
            <div className="po-card-head">
              <h2 id="trust-controls-heading" className="po-title">
                2. Cryptographic &amp; Security Controls (Live)
              </h2>
              <span className="po-tag">Fail-Closed</span>
            </div>
            <dl className="po-kv-list" style={{ marginTop: 10 }}>
              <div>
                <dt>Server-bound policy</dt>
                <dd>
                  Agents send only a <span className="po-mono">policy_id</span>. Inline caller overrides of approved
                  vendors, payout destinations, spend caps, or tenant boundaries are rejected with HTTP 400.
                </dd>
              </div>
              <div>
                <dt>Ed25519 receipts</dt>
                <dd>
                  Every verdict returns a canonical 22-field Ed25519-signed receipt with a 600-second TTL and
                  single-use <span className="po-mono">jti</span> replay protection, verifiable offline via{' '}
                  <span className="po-mono">GET /api/v1/polaris/keys/{'{keyId}'}</span> or{' '}
                  <Link className="po-link" href={links.verify}>
                    /verify
                  </Link>
                  .
                </dd>
              </div>
              <div>
                <dt>Fail-closed L1 &amp; L2</dt>
                <dd>
                  Any model timeout, cross-model disagreement, truncated PDF, missing visual artifact, or unreachable
                  VLM service resolves to <span className="po-mono">FAIL</span> or{' '}
                  <span className="po-mono">ESCALATE</span>—never <span className="po-mono">PASS</span>.
                </dd>
              </div>
              <div>
                <dt>Web &amp; webhook hardening</dt>
                <dd>
                  HSTS (<span className="po-mono">max-age=63072000; includeSubDomains</span>),{' '}
                  <span className="po-mono">X-Frame-Options: DENY</span>,{' '}
                  <span className="po-mono">frame-ancestors &apos;none&apos;</span>, strict Origin enforcement, and
                  HMAC-signed <span className="po-mono">polaris-sync</span> webhooks with SSRF guards.
                </dd>
              </div>
            </dl>
          </section>
        </div>

        <section className="po-card" style={{ marginBottom: 20 }} aria-labelledby="trust-subprocessors-heading">
          <div className="po-card-head">
            <h2 id="trust-subprocessors-heading" className="po-title">
              3. Subprocessors &amp; Model Infrastructure
            </h2>
            <span className="po-tag">Zero Meta · Zero PRC Weights</span>
          </div>
          <p className="po-help" style={{ marginTop: 6 }}>
            Built-in demo scenarios run deterministic server checks with zero external AI calls. Live PDF and
            screenshot uploads route only through the infrastructure below:
          </p>
          <div className="po-compare-wrap">
            <table className="po-compare-table">
              <thead>
                <tr>
                  <th>Subprocessor</th>
                  <th>Purpose</th>
                  <th>Data Processed</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {SUBPROCESSORS.map((item) => (
                  <tr key={item.name}>
                    <td data-label="Subprocessor" style={{ fontWeight: 600, color: '#ffffff' }}>
                      {item.name}
                    </td>
                    <td data-label="Purpose" style={{ color: '#e5e7eb' }}>
                      {item.role}
                    </td>
                    <td data-label="Data Processed">{item.data}</td>
                    <td data-label="Status">
                      <span className="po-tag">{item.scope}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="po-sub-grid">
          <section className="po-card" aria-labelledby="trust-roadmap-heading">
            <div className="po-card-head">
              <h2 id="trust-roadmap-heading" className="po-title">
                4. Compliance &amp; Enterprise Deployment Posture
              </h2>
              <span className="po-tag">Honest Scope</span>
            </div>
            <dl className="po-kv-list" style={{ marginTop: 10 }}>
              <div>
                <dt>Available today</dt>
                <dd>
                  Read-only 14-day Shadow-Mode Pilots (zero payment-rail write access), historical batch invoice audits,
                  self-hosted Apache 2.0 Gemma 4 BF16 merged-LoRA weights (controlled pre-pilot benchmark:{' '}
                  <span className="po-mono">100</span> combined eval cases — <span className="po-mono">40/40</span>{' '}
                  sealed holdout + <span className="po-mono">60</span> unseen external blind invoices,{' '}
                  <span className="po-mono">0</span> false approvals; validated on each customer&apos;s own invoice
                  distribution during shadow mode), split-plane AES-256-GCM VLM evidence envelopes, automated Security CI
                  (CodeQL SAST, TruffleHog secret scanning, adversarial red-team tests, weekly live black-box &amp;
                  OpenAPI fuzzing), RFC 9116 <span className="po-mono">/.well-known/security.txt</span>, and offline
                  Ed25519 receipt auditing.
                </dd>
              </div>
              <div>
                <dt>Enterprise roadmap</dt>
                <dd>
                  Independent third-party penetration test &amp; Letter of Attestation, formal SOC 2 Type I/II audit,
                  customer-managed cloud HSM/KMS (AWS/GCP KMS) key custody, dedicated single-tenant VPC deployment, and
                  signed DPA agreements for production contracts.
                </dd>
              </div>
            </dl>
          </section>

          <section className="po-card" aria-labelledby="trust-contact-heading">
            <div className="po-card-head">
              <h2 id="trust-contact-heading" className="po-title">
                5. Security Review &amp; Shadow-Mode Pilots
              </h2>
              <span className="po-tag">Direct Follow-Up</span>
            </div>
            <p className="po-help" style={{ marginTop: 8, fontSize: 13 }}>
              Evaluating PolarisOne for an enterprise AP workflow or AI-agent stack? Start with a zero-integration
              historical invoice audit or 14-day read-only Shadow-Mode Pilot with explicit measurable exit criteria
              before touching any live payment rail.
            </p>
            <div className="po-hero-ctas">
              <Link className="po-cta-primary" href={links.pilot}>
                Request a Shadow-Mode Pilot
              </Link>
              <Link className="po-cta-secondary" href={links.verify}>
                Verify a Receipt
              </Link>
              <Link className="po-cta-link" href={links.compare}>
                Architecture Matrix
              </Link>
            </div>
          </section>
        </div>
      </main>

      <footer className="po-foot">
        <div className="po-foot-row">
          <strong>PolarisOne · A product of Ursa Holdings</strong>
          <p>Factual security &amp; data-handling documentation aligned to live production code.</p>
        </div>
        <p className="po-foot-micro">
          Verdicts are advice. Your own rules decide payment.{' '}
          <a className="po-link" href="/.well-known/polaris-agent-card.json">
            Agent Card
          </a>
          {' · '}
          <a className="po-link" href="/polaris-openapi.json">
            OpenAPI
          </a>
          {' · '}
          <a className="po-link" href="/.well-known/security.txt">
            security.txt
          </a>
        </p>
      </footer>
    </div>
  );
}
