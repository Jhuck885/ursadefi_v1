import type { Metadata } from 'next';
import Link from 'next/link';
import HomeClient from './HomeClient';
import { META, C } from '@/lib/site-copy';
import HowItWorksSteps from '@/components/site/HowItWorksSteps';

export const metadata: Metadata = {
  title: { absolute: META.home.title },
  description: META.home.description,
  alternates: { canonical: '/' },
};

export default function Home() {
  return (
    <>
      <HomeClient />
      {/* Server-rendered summary so crawlers and AI engines that don't run JS see the facts. */}
      <section className="mx-auto max-w-[640px] px-4 py-16 min-[601px]:px-6 min-[601px]:py-24">
        <h2 className="ui-h2 mb-3">How UrsaDeFi works</h2>
        <p className="ui-lede mb-8">
          {C.C1} {C.C2}
        </p>
        <HowItWorksSteps />
        <p className="mt-6">
          <Link href="/faq" className="ui-link font-medium">
            Read the FAQ
          </Link>
        </p>
      </section>
    </>
  );
}
