import type { Metadata } from 'next';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import './polaris.css';

export const metadata: Metadata = {
  icons: {
    icon: [
      { url: '/polaris-icon.svg?v=2', type: 'image/svg+xml' },
      { url: '/polaris-icon-32.png?v=2', type: 'image/png', sizes: '32x32' },
      { url: '/polaris-favicon.ico?v=2', sizes: 'any' },
    ],
    shortcut: '/polaris-favicon.ico?v=2',
    apple: '/polaris-apple-touch-icon.png?v=2',
  },
};

export default function PolarisLayout({ children }: { children: React.ReactNode }) {
  return <div className="po-fonts">{children}</div>;
}
