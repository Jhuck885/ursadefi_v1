import type { CSSProperties } from 'react';

/**
 * Ursa Invoice bear mark: transparent, no shadow, follows the theme toggle
 * (black in light mode, white in dark mode). The PNG is used only as an alpha mask,
 * and the colour comes from CSS (.brand-mark in globals.css) unless `style` sets one.
 */
export default function BrandMark({ className = 'h-8 w-8', style }: { className?: string; style?: CSSProperties }) {
  return <span role="img" aria-label="Ursa Invoice logo" className={`brand-mark inline-block flex-shrink-0 ${className}`} style={style} />;
}
