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
  const canonicalUrl = polarisHost ? 'https://polarisone.xyz/compare' : '/products/polaris-one/compare';
  return {
    title: { absolute: 'Compare Multimodal vs Text-Only Guardrails | PolarisOne' },
    description:
      'Architectural comparison of PolarisOne (Apache 2.0 Gemma 4 BF16 VLM, 3-of-3 PDF consensus, Vendor Bank-Change Lock, Ed25519 receipts) vs text-only agent payment guards.',
    applicationName: 'PolarisOne',
    robots: POLARIS_ROBOTS_META,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      type: 'website',
      siteName: 'PolarisOne',
      title: 'Compare Multimodal vs Text-Only Guardrails | PolarisOne',
      description: 'Multimodal visual & policy guardrails vs text-only AI agent evaluators.',
      url: canonicalUrl,
    },
    twitter: {
      card: 'summary',
      title: 'Compare Multimodal vs Text-Only Guardrails | PolarisOne',
      description: 'Multimodal visual & policy guardrails vs text-only AI agent evaluators.',
    },
  };
}

const COMPARISON_ROWS = [
  {
    capability: 'Multimodal Pixel / UI Verification',
    polaris: 'Self-hosted Google Gemma 4 E4B native BF16 merged-LoRA VLM inspecting live ERP/CRM/payment screenshots + PDFs (p50 4.68s)',
    screwtape: 'Text/JSON judge over caller-supplied strings (Workers AI / Groq)',
    others: 'Text / JSON evaluation only (CrossCheck, Toll402, LangSmith)',
  },
  {
    capability: 'Correlated Error Mitigation',
    polaris: 'Heterogeneous 3-of-3 consensus (Anthropic + OpenAI + Google) + fail-closed L1',
    screwtape: 'Caller-side multi-answer POST /v1/consensus risk check',
    others: 'Single model evaluator or heuristic prompt checks',
  },
  {
    capability: 'Human-in-the-Loop Escalation',
    polaris: 'Stateful ESCALATE queue + agent pause/resume polling + retraining flywheel export',
    screwtape: 'Stateless pass / fail / retry verdicts',
    others: 'Pass / fail score or offline trace observability',
  },
  {
    capability: 'Data Custody & Breach Resilience',
    polaris:
      'AP Gate stores SHA-256 hashes + signed receipts only (no raw PDFs in Postgres); VLM service implements split-plane hash-chained ledger + AES-256-GCM split-KEK evidence envelopes (optional Azure Postgres/Blob)',
    screwtape: 'In-memory evaluation + salted duplicate hashes on single-cloud Workers/D1',
    others: 'Hosted SaaS logs / tenant telemetry retention',
  },
  {
    capability: 'Sovereign Weights (Zero Meta / Zero PRC)',
    polaris: 'Apache 2.0 Google Gemma 4 E4B QLoRA; deployable in customer VPC or serverless GPU',
    screwtape: 'Managed text API wrappers (Workers AI / Groq)',
    others: 'Proprietary closed APIs or generic model routing',
  },
  {
    capability: 'Schema Drift & Self-Maintenance',
    polaris: 'polaris-sync OpenAPI SHA-256 pinning, classified drift check, signed webhooks',
    screwtape: 'Static REST + MCP docs & OpenAPI',
    others: 'Manual SDK upgrades',
  },
  {
    capability: 'Cryptographic Receipts',
    polaris: 'Ed25519 22-field canonical receipt + single-use jti consume + public /verify',
    screwtape: 'Ed25519 hash-chained receipts + public /verify',
    others: 'Ed25519 (CrossCheck) or none / proprietary logs',
  },
] as const;

export default async function PolarisComparePage() {
  const h = await headers();
  const polarisHost = h.get('x-polaris-host') === '1';
  const links = polarisLinks(polarisHost);
  const canonicalOrigin = polarisHost ? 'https://polarisone.xyz' : 'https://www.ursadefi.com';
  const homePath = polarisHost ? '/' : '/products/polaris-one';
  const selfPath = polarisHost ? '/compare' : '/products/polaris-one/compare';

  return (
    <div className="po-root">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: polarisBreadcrumbLdJson(polarisHost, [
            { name: 'PolarisOne', path: homePath },
            { name: 'Compare', path: selfPath },
          ]),
        }}
      />
      <PolarisHeader polarisHost={polarisHost} active="compare" statusLabel="ARCHITECTURE MATRIX · 2026" />
      <p className="po-strip" role="note">
        FACTUAL ARCHITECTURE COMPARISON · ENTERPRISE MULTIMODAL ENFORCEMENT VS TEXT-ONLY GUARDRAILS
      </p>

      <main className="po-sub-main">
        <div className="po-sub-hero">
          <p className="po-micro po-amber">POLARIS ONE · MARKET POSITIONING</p>
          <h1 className="po-wp-title" style={{ marginTop: 6 }}>
            Why Visual + Policy Enforcement Beats Text-Only Agent Guards
          </h1>
          <p className="po-help" style={{ maxWidth: 880, fontSize: 15 }}>
            Lightweight pay-per-call evaluators check text strings after an agent already extracted them. When an ERP
            invoice screenshot is altered, a payout IBAN is spoofed in the UI, or a vendor embeds prompt injection in a
            PDF pixel layer, text-only judges never see the tampering. Polaris One inspects the pixels directly with
            self-hosted Apache 2.0 Gemma 4, enforces deterministic L1 caps, and pauses uncertain transactions for CFO
            sign-off.
          </p>
        </div>

        <section className="po-card" style={{ marginBottom: 20 }}>
          <div className="po-card-head">
            <h2 className="po-title">Capability Matrix</h2>
            <span className="po-tag">Updated Dec 2026 · Factual Public Specs</span>
          </div>

          <div className="po-compare-wrap">
            <table className="po-compare-table">
              <thead>
                <tr>
                  <th>Capability</th>
                  <th className="po-amber">Polaris One (polarisone.xyz)</th>
                  <th>Screwtape.ai</th>
                  <th>CrossCheck / Toll402 / LangSmith</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.capability}>
                    <td data-label="Capability" style={{ fontWeight: 600, color: '#ffffff' }}>{row.capability}</td>
                    <td data-label="Polaris One" style={{ color: '#e5e7eb' }}>{row.polaris}</td>
                    <td data-label="Screwtape.ai">{row.screwtape}</td>
                    <td data-label="Others">{row.others}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="po-sub-grid">
          <section className="po-card">
            <div className="po-card-head">
              <h2 className="po-title">Verified Benchmark Transparency</h2>
              <span className="po-tag">SHA-256 Sealed</span>
            </div>
            <p className="po-help" style={{ marginTop: 8 }}>
              <strong style={{ color: '#ffffff' }}>1. Synthetic Adversarial Holdout (<span className="po-mono">polaris-eval-v1</span>):</strong>{' '}
              <span className="po-mono">40 / 40</span> exact vote matches, <span className="po-mono">0</span> false approvals,{' '}
              <span className="po-mono">1.0</span> escalation recall, median latency <span className="po-mono">13.59 s</span>{' '}
              (<span className="po-mono">p95: 15.25 s</span>) on serverless NVIDIA L4/A10G (<span className="po-mono">report_sha256: f4e25314…</span>).
            </p>
            <p className="po-help" style={{ marginTop: 8 }}>
              <strong style={{ color: '#ffffff' }}>2. Uncontaminated External Blind Invoices (<span className="po-mono">polaris-blind-external-invoice-v1</span>):</strong>{' '}
              <span className="po-mono">24 / 24</span> unseen <span className="po-mono">katanaml</span> test invoices:{' '}
              <span className="po-mono">8 / 8</span> clean specificity, <span className="po-mono">8 / 8</span> visual prompt-injection catch,{' '}
              <span className="po-mono">8 / 8</span> spoofed claim catch, <span className="po-mono">0</span> false approvals{' '}
              (<span className="po-mono">report_sha256: e92a5418…</span>).
            </p>
            <div className="po-hero-ctas">
              <Link className="po-cta-primary" href={links.home}>
                Run Live Gemma 4 Scan
              </Link>
              <Link className="po-cta-secondary" href={links.verify}>
                Verify a Receipt
              </Link>
            </div>
          </section>

          <section className="po-card">
            <div className="po-card-head">
              <h2 className="po-title">Instant MCP &amp; Sandbox Quickstart</h2>
              <span className="po-tag">No Signup Required</span>
            </div>
            <p className="po-help" style={{ marginTop: 8 }}>
              Connect Claude Desktop, Cursor, CrewAI, or LangGraph to Polaris One in 30 seconds or fetch scoped session
              credentials from <span className="po-mono">GET {canonicalOrigin}/api/v1/polaris/sandbox</span>.
            </p>
            <pre className="po-code po-mono">
{`{
  "mcpServers": {
    "polaris-one": {
      "url": "${canonicalOrigin}/api/v1/polaris/mcp",
      "headers": {
        "Authorization": "Bearer polaris_demo_sandbox"
      }
    }
  }
}`}
            </pre>
          </section>
        </div>
      </main>

      <footer className="po-foot">
        <div className="po-foot-row">
          <strong>A product of Ursa Holdings</strong>
          <p>Polaris One benchmarks report exact evaluation scope without synthetic/live conflation.</p>
        </div>
        <p className="po-foot-micro">Agent Card: /.well-known/polaris-agent-card.json · LLMs Index: /llms.txt</p>
      </footer>
    </div>
  );
}
