'use client';

import { useEffect, useState } from 'react';
import SiteBackground from '@/components/background/SiteBackground';
import Avatar from '@/components/profile/Avatar';
import { useWallet } from '@/context/WalletContext';
import { readDeviceProfile } from '@/lib/profile-save';
import { isSafeLogo } from '@/lib/invoice-html';

type Cached = { companyName?: string; username?: string; logoDataUrl?: string };

/** Reads the profile the Profile page already caches on this device. Display only. */
export function readCachedProfile(raw: string | null): Cached {
  if (!raw) return {};
  try {
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return {};
    const s = (v: unknown) => (typeof v === 'string' ? v : undefined);
    const logo = s(p.logoDataUrl);
    return {
      companyName: s(p.companyName)?.slice(0, 80),
      username: s(p.username)?.slice(0, 40),
      logoDataUrl: isSafeLogo(logo) ? logo : undefined,
    };
  } catch {
    return {};
  }
}

export function ProfileBannerView({ name, logo, sub }: { name: string; logo?: string; sub?: string }) {
  return (
    <section className="mb-6" data-testid="profile-banner">
      <div className="relative aspect-[3/1] w-full overflow-hidden rounded-2xl border border-[var(--border-color)]">
        <SiteBackground variant="banner" contained />
      </div>
      <div className="relative -mt-10 flex items-end gap-3 pl-4 sm:-mt-12">
        <div className="flex h-20 w-20 flex-shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-[var(--site-base)] bg-[var(--site-base)] sm:h-24 sm:w-24">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" className="h-full w-full object-contain" />
          ) : (
            <Avatar size={72} />
          )}
        </div>
        <div className="min-w-0 pb-1">
          <div className="truncate text-xl font-bold tracking-tight text-[var(--text-primary)]">{name}</div>
          {sub && <div className="truncate text-sm text-[var(--text-muted)]">{sub}</div>}
        </div>
      </div>
    </section>
  );
}

export default function ProfileBanner() {
  const { wallet } = useWallet();
  const [p, setP] = useState<Cached>({});
  useEffect(() => {
    // Current wallet's device copy only.
    setP(readCachedProfile(wallet?.address ? readDeviceProfile(localStorage, wallet.address).raw : null));
  }, [wallet?.address]);
  const name = p.companyName || p.username || 'Your business';
  return <ProfileBannerView name={name} logo={p.logoDataUrl} sub={p.username && p.companyName ? `@${p.username}` : undefined} />;
}
