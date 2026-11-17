import type { Metadata } from 'next';
import SignupClient from './SignupClient';

export const metadata: Metadata = {
  title: 'Sign up',
  description: 'Create your Ursa Invoice account: business details, then connect Xaman for payouts.',
  alternates: { canonical: '/signup' },
};

export default function SignupPage() {
  return <SignupClient />;
}
