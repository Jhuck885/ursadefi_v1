import BrandMark from '@/components/layout/BrandMark';
import { avatarColor } from '@/lib/avatars';

/** Round profile avatar: the bear mark, in the theme colour (default) or a preset colour. */
export default function Avatar({ id, size = 40 }: { id?: unknown; size?: number }) {
  const color = avatarColor(id);
  return (
    <span
      className="inline-flex items-center justify-center rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] flex-shrink-0"
      style={{ width: size, height: size }}
      data-avatar={color ?? 'theme'}
    >
      <BrandMark className="" style={{ width: size * 0.7, height: size * 0.7, ...(color ? { backgroundColor: color } : {}) }} />
    </span>
  );
}
