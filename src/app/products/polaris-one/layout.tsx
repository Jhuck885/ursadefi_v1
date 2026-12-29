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
      { url: '/polaris-icon.svg', type: 'image/svg+xml' },
      { url: '/polaris-favicon.ico', sizes: 'any' },
    ],
    shortcut: '/polaris-favicon.ico',
    apple: '/polaris-apple-touch-icon.png',
  },
};

export default function PolarisLayout({ children }: { children: React.ReactNode }) {
  return <div className="po-fonts">{children}</div>;
}
