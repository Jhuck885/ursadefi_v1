import './globals.css';
import type { Metadata } from 'next';
import { Inter, Poppins } from 'next/font/google';
import VercelInsights from '@/components/analytics/VercelInsights';
import ClientShell from '@/components/layout/ClientShell';
import { META, SITE_URL, siteJsonLd, ldJson } from '@/lib/site-copy';

// Inter is the interface font. Poppins is loaded for the "UrsaDeFi" wordmark only.
const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['700'],
  variable: '--font-poppins',
  display: 'swap',
});

// Server-rendered defaults (crawlers that don't run JS see these). Pages override title,
// description and canonical. No canonical here, so pages never inherit the home canonical.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: META.home.title,
  description: META.home.description,
  applicationName: 'UrsaDeFi',
  icons: { icon: '/ursa-logo.png', shortcut: '/ursa-logo.png', apple: '/ursa-logo.png' },
  openGraph: {
    type: 'website',
    siteName: 'UrsaDeFi',
    title: META.home.title,
    description: META.home.description,
    url: `${SITE_URL}/`,
    images: [{ url: '/ursa-logo.png', alt: 'UrsaDeFi logo' }],
  },
  twitter: {
    card: 'summary',
    title: META.home.title,
    description: META.home.description,
    images: ['/ursa-logo.png'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${poppins.variable} dark`} suppressHydrationWarning>
      <head>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(siteJsonLd()) }} />
      </head>
      <body className="min-h-screen text-[var(--text)]">
        <ClientShell>{children}</ClientShell>
        <VercelInsights />
      </body>
    </html>
  );
}
