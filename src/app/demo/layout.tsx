import type { Metadata } from 'next';
import { isDemoPreviewEnabled } from '@/lib/demo-preview-gate';
import { requireDemoPreview } from './guard';
import DemoShell from './DemoShell';

// Evaluate the gate on every request (server env), never at build time.
export const dynamic = 'force-dynamic';

const robots: Metadata['robots'] = {
  index: false,
  follow: false,
  nocache: true,
  googleBot: { index: false, follow: false },
};

// Title only when the preview is on, so a production 404 says nothing about the demo.
export function generateMetadata(): Metadata {
  return isDemoPreviewEnabled() ? { title: 'Demo preview | UrsaDeFi', robots } : { robots };
}

/** View-only demo. 404 everywhere except Vercel preview deployments and local dev. */
export default function DemoLayout({ children }: { children: React.ReactNode }) {
  requireDemoPreview();
  return <DemoShell>{children}</DemoShell>;
}
