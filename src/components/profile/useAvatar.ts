'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/data-client';
import { avatarOrDefault, type AvatarId, DEFAULT_AVATAR } from '@/lib/avatars';
import { isDemoWallet } from '@/lib/demo';

export const AVATAR_EVENT = 'ursadefi-avatar-updated';

/** The signed-in wallet's avatar from /api/data/profile; default bear when signed out, demo, or unset. */
export function useAvatar(address?: string | null): AvatarId {
  const [id, setId] = useState<AvatarId>(DEFAULT_AVATAR);
  useEffect(() => {
    let live = true;
    if (!address || isDemoWallet(address)) {
      setId(DEFAULT_AVATAR);
    } else {
      api
        .getProfile()
        .then((r) => { if (live) setId(avatarOrDefault(r?.data?.avatar)); })
        .catch(() => { if (live) setId(DEFAULT_AVATAR); });
    }
    const on = (e: Event) => setId(avatarOrDefault((e as CustomEvent).detail));
    window.addEventListener(AVATAR_EVENT, on);
    return () => {
      live = false;
      window.removeEventListener(AVATAR_EVENT, on);
    };
  }, [address]);
  return id;
}
