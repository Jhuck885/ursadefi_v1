'use client';

import { usePathname } from 'next/navigation';
import SiteBackground from './SiteBackground';
import { variantForPath } from '@/lib/site-background';

/** Picks the background variant for the current route. Mounted once in the app shell. */
export default function RouteBackground() {
  return <SiteBackground variant={variantForPath(usePathname())} />;
}
