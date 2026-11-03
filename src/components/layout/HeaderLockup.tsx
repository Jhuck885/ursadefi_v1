'use client';

import BrandMark from '@/components/layout/BrandMark';

/**
 * Site + app chrome lockup: theme-aware BrandMark + "Ursa"
 * (VERT Rev 1.2, 2026-11-03). Not for invoice documents.
 */
export default function HeaderLockup({
  className = '',
  size = 32,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <span className={`header-lockup ${className}`.trim()}>
      <BrandMark className="header-lockup-mark" style={{ width: size, height: size }} />
      <span className="header-lockup-word" style={size > 36 ? { fontSize: '1.5rem' } : undefined}>
        Ursa
      </span>
    </span>
  );
}
