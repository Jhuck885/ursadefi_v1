'use client';

import { useEffect, useState } from 'react';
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
      {/* Softened cover: static surface → accent-soft, no art, no animation. */}
      <div
        data-testid="profile-cover"
        className="relative aspect-[3/1] w-full overflow-hidden rounded-[var(--r-md)] border border-[var(--border)] bg-[linear-gradient(135deg,var(--surface),var(--accent-soft))]"
      />
      {/* Avatar on the 16px grid with a fixed 32px overlap at every width. */}
      <div className="relative -mt-8 flex items-end gap-3 pl-4">
        <div className="flex h-[72px] w-[72px] flex-shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border)] bg-[var(--bg)] shadow-[var(--shadow-1)]">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" className="h-full w-full object-contain" />
          ) : (
            <Avatar size={72} />
          )}
        </div>
        <div className="min-w-0 pb-1">
          <div className="ui-h3 truncate">{name}</div>
          {sub && <div className="truncate text-[13px] leading-5 text-[var(--text-3)]">{sub}</div>}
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
