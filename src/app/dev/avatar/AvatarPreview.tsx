'use client';

import { useState } from 'react';
import WalletBox from '@/components/profile/WalletBox';
import AvatarPicker from '@/components/profile/AvatarPicker';
import { DEFAULT_AVATAR, type AvatarId } from '@/lib/avatars';

export default function AvatarPreview() {
  const [id, setId] = useState<AvatarId>(DEFAULT_AVATAR);
  return (
    <div className="flex gap-8 p-6">
      <aside className="w-64 border border-[var(--border-color)] rounded-xl">
        <div className="p-6 border-b border-[var(--border-color)]">
          <WalletBox avatar={id} shortAddress="rs6nu5...YTQi" />
        </div>
      </aside>
      <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-2xl p-6">
        <h2 className="font-semibold text-lg mb-4">Profile avatar</h2>
        <AvatarPicker value={id} onChange={setId} />
      </div>
    </div>
  );
}
