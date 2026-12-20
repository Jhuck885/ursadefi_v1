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
        <h1>Polaris One checks an invoice against the buyer&apos;s policy before an AI agent pays it.</h1>
        <p className="po-frame-meta po-mono">Input → Verify → Signed verdict</p>
      </div>
      <main>
        <PolarisWorkbench />
      </main>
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
          <p>Sample fixtures for quick testing. Uploaded PDFs run live multi-model verification against the demo policy.</p>
        </div>
        <p className="po-foot-micro">Verdicts are advice. Your own rules decide payment.</p>
      </footer>
    </div>
  );
}
