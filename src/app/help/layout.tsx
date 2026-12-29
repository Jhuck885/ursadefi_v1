import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: { absolute: 'About Ursa Invoice' },
  alternates: { canonical: '/help' },
  openGraph: {
    title: 'About Ursa Invoice',
    url: '/help',
  },
};

export default function HelpLayout({ children }: { children: React.ReactNode }) {
  return children;
}
