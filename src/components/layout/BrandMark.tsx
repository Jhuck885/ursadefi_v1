/**
 * UrsaDeFi bear mark: transparent, no shadow, follows the theme toggle
 * (black in light mode, white in dark mode). The PNG is used only as an alpha mask,
 * and the colour comes from CSS (.brand-mark in globals.css).
 */
export default function BrandMark({ className = 'h-8 w-8' }: { className?: string }) {
  return <span role="img" aria-label="UrsaDeFi logo" className={`brand-mark inline-block flex-shrink-0 ${className}`} />;
}
