import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: { absolute: 'Login | Ursa Invoice' },
  alternates: { canonical: '/login' },
  openGraph: {
    title: 'Login | Ursa Invoice',
    url: '/login',
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
