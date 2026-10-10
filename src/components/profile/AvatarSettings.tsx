'use client';

import { useState } from 'react';
import AvatarPicker from './AvatarPicker';
import Avatar from './Avatar';
import { useAvatar, AVATAR_EVENT } from './useAvatar';
import { api } from '@/lib/data-client';
import type { AvatarId } from '@/lib/avatars';

/** Profile card: pick a preset bear avatar, saved server-side via PUT /api/data/profile. */
export default function AvatarSettings({ address, demo }: { address?: string | null; demo: boolean }) {
  const current = useAvatar(address);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const choose = async (id: AvatarId) => {
    if (demo) {
      setMsg('Avatar choices are saved for signed-in wallets only (not in the demo).');
      return;
    }
    setBusy(true);
    setMsg(null);
    const r = await api.saveProfile({ avatar: id });
    setBusy(false);
    if (r.error) {
      setMsg(r.error === 'Avatar not available yet' ? 'Avatars are not available yet. Try again later.' : 'Could not save your avatar.');
      return;
    }
    window.dispatchEvent(new CustomEvent(AVATAR_EVENT, { detail: id }));
    setMsg('Saved.');
  };

  return (
    <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-2xl p-6 mb-6">
      <h2 className="font-semibold text-lg mb-1 flex items-center gap-3">
        <Avatar id={current} size={32} />
        Profile avatar
      </h2>
      <p className="text-sm text-[var(--text-muted)] mb-4">Shown in your wallet box. The bear follows your light or dark theme.</p>
      <AvatarPicker value={current} onChange={choose} disabled={busy} />
      {msg && <p className="text-xs text-[var(--text-muted)] mt-3">{msg}</p>}
    </div>
  );
}
