'use client';

import Image from 'next/image';

/** Site + app chrome lockup: bear mark + "Ursa" (VERT 2026-11-03). Not for invoice documents. */
export default function HeaderLockup({
  className = '',
  size = 32,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <span className={`header-lockup ${className}`.trim()}>
      <Image
        src="/ursa-logo.png"
        alt=""
        width={size}
        height={size}
        className="header-lockup-mark logo-clean"
        style={{ width: size, height: size }}
        priority
      />
      <span className="header-lockup-word" style={size > 36 ? { fontSize: '1.5rem' } : undefined}>
        Ursa
      </span>
    </span>
  );
}
