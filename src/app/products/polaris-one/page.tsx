import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ATTRIBUTION,
  EVIDENCE,
  FAIL_PROOF,
  HOLDINGS,
  HOW_STEPS,
  INTEGRATIONS,
  NOT_A_FIT,
  PILOT,
  PILOT_PUBLIC_CONTACT,
  POLARIS_META,
  POLARIS_PATH,
  PRODUCTS_PATH,
  VERDICTS,
  pilotMailto,
  polarisLdJson,
  type VerdictTone,
} from '@/lib/products';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: { absolute: POLARIS_META.title },
  description: POLARIS_META.description,
  alternates: { canonical: POLARIS_PATH },
  openGraph: {
    title: POLARIS_META.title,
    description: POLARIS_META.description,
    url: POLARIS_PATH,
  },
  twitter: { title: POLARIS_META.title, description: POLARIS_META.description },
};

const TONE_COLOR: Record<VerdictTone, string> = {
  fail: 'var(--danger)',
  escalate: 'var(--warning-fg)',
  none: 'var(--text-muted)',
};

export default function PolarisOnePage() {
  return (
    <main className="text-[var(--text-primary)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: polarisLdJson() }} />

      <section className="home-hero">
        <div className="home-wrap home-hero-grid">
          <div>
            <p className="home-eyebrow">Polaris One · {HOLDINGS}</p>
            <h1 className="home-h1">An invoice gate that never says PASS.</h1>
            <p className="home-lede">
              Polaris One is an invoice verification gate built for enterprise AP and finance teams.
              It returns FAIL or ESCALATE only, never PASS. PASS = 0, so it never rubber-stamps a
              fraudulent or tampered invoice. A person always decides payment.
            </p>
            <div className="hero-cta-row mt-8">
              <a href={pilotMailto()} className="btn-primary px-6 py-3 text-base inline-flex items-center justify-center">
                {PILOT.label}
              </a>
              <a href="#how" className="btn-outline px-6 py-3 text-base inline-flex items-center justify-center">
                How it works
              </a>
            </div>
          </div>

          <aside className="home-sample" aria-label="Verdicts Polaris One can return">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-4">
              Two verdicts. PASS is not one of them.
            </p>
            <ul className="space-y-4 list-none p-0 m-0">
              {VERDICTS.map((verdict) => (
                <li key={verdict.id} className="border-t border-[var(--border-color)] pt-4 first:border-t-0 first:pt-0">
                  <div className="font-semibold tracking-wide" style={{ color: TONE_COLOR[verdict.tone] }}>
                    {verdict.word}
                  </div>
                  <p className="mt-1 text-sm text-[var(--text-secondary)] leading-relaxed">{verdict.body}</p>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </section>

      <section className="home-section" id="how" aria-labelledby="how-heading">
        <div className="home-wrap">
          <p className="home-eyebrow">How it works</p>
          <h2 id="how-heading" className="home-h2">
            Mismatched-family checks, then line-level proof.
          </h2>
          <p className="home-lede">
            Polaris One uses mismatched-family multi-model verification and deterministic line-level
            code checks. A person still decides whether the invoice is paid.
          </p>
          <ol className="mt-10 grid gap-5 list-none p-0 m-0 md:grid-cols-2">
            {HOW_STEPS.map((step, index) => (
              <li key={step.title} className="home-card">
                <span className="home-step-num" aria-hidden>
                  {index + 1}
                </span>
                <h3 className="font-semibold text-lg mb-2">{step.title}</h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="home-section" id="proof" style={{ background: 'var(--bg-secondary)' }} aria-labelledby="proof-heading">
        <div className="home-wrap grid gap-10 md:grid-cols-2 items-start">
          <div>
            <p className="home-eyebrow">Line-level proof</p>
            <h2 id="proof-heading" className="home-h2">
              Every FAIL names the line.
            </h2>
            <p className="home-lede">
              A FAIL carries exact line-level proof from the invoice. These are the kinds of problems
              the proof can name. They are not published results.
            </p>
          </div>
          <ul className="space-y-3 list-none p-0 m-0">
            {FAIL_PROOF.map((item) => (
              <li key={item} className="home-card text-sm text-[var(--text-primary)]">
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="home-section" id="boundaries" aria-labelledby="boundaries-heading">
        <div className="home-wrap">
          <p className="home-eyebrow">What it is not</p>
          <h2 id="boundaries-heading" className="home-h2">
            Advice for a person. Not a rubber stamp.
          </h2>
          <ul className="mt-10 grid gap-5 list-none p-0 m-0 md:grid-cols-2">
            {NOT_A_FIT.map((item) => (
              <li key={item} className="home-card text-sm text-[var(--text-secondary)] leading-relaxed">
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="home-section" id="integrations" style={{ background: 'var(--bg-secondary)' }} aria-labelledby="integrations-heading">
        <div className="home-wrap max-w-3xl">
          <p className="home-eyebrow">{INTEGRATIONS.title}</p>
          <h2 id="integrations-heading" className="home-h2">
            Where the invoices already live.
          </h2>
          <p className="home-lede" style={{ maxWidth: '40rem' }}>
            {INTEGRATIONS.body}
          </p>
        </div>
      </section>

      <section className="home-section" id="evidence" aria-labelledby="evidence-heading">
        <div className="home-wrap">
          <p className="home-eyebrow">Evidence</p>
          <h2 id="evidence-heading" className="home-h2">
            {EVIDENCE.title}
          </h2>
          <p className="home-lede">{EVIDENCE.body}</p>
          <ul className="home-grid-3 mt-10 list-none p-0 m-0">
            {EVIDENCE.slots.map((slot) => (
              <li key={slot.label} className="home-card">
                <h3 className="font-semibold">{slot.label}</h3>
                <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">{slot.note}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="home-section" id="pilot" style={{ background: 'var(--bg-secondary)' }} aria-labelledby="pilot-heading">
        <div className="home-wrap text-center">
          <p className="home-eyebrow">Pilot</p>
          <h2 id="pilot-heading" className="home-h2">
            {PILOT.title}
          </h2>
          <p className="home-lede mx-auto">{PILOT.body}</p>
          <div className="hero-cta-row mt-8 justify-center">
            <a href={pilotMailto()} className="btn-primary px-8 py-3.5 text-base inline-flex items-center justify-center">
              {PILOT.label}
            </a>
          </div>
          <p className="mt-4 text-sm text-[var(--text-muted)]">
            Your email app opens with the request filled in. You can also message{' '}
            <a href={PILOT_PUBLIC_CONTACT} className="underline" target="_blank" rel="noopener noreferrer">
              @UrsaDeFi
            </a>
            , the public contact for {HOLDINGS}.
          </p>
          <p className="mt-8 text-sm">
            <Link href={PRODUCTS_PATH} className="underline">
              All products
            </Link>
          </p>
        </div>
      </section>

      <section className="home-section" style={{ paddingTop: 0 }}>
        <div className="home-wrap">
          <p className="text-sm text-[var(--text-muted)] max-w-3xl">{ATTRIBUTION}</p>
        </div>
      </section>
    </main>
  );
}
