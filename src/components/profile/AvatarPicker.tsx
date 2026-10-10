'use client';

import Avatar from './Avatar';
import { AVATARS, type AvatarId } from '@/lib/avatars';

export default function AvatarPicker({
  value,
  onChange,
  disabled,
}: {
  value: AvatarId;
  onChange: (id: AvatarId) => void;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Profile avatar" className="flex flex-wrap gap-3">
      {AVATARS.map((a) => {
        const on = a.id === value;
        return (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={a.label}
            title={a.label}
            disabled={disabled}
            onClick={() => onChange(a.id)}
            className={`rounded-full p-1 transition ${on ? 'ring-2 ring-[var(--brand-primary)]' : 'ring-1 ring-transparent hover:ring-[var(--border-color)]'} disabled:opacity-50`}
          >
            <Avatar id={a.id} size={44} />
          </button>
        );
      })}
    </div>
  );
}
