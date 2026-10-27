/**
 * Ursa Invoice wordmark for app/site chrome only (header/nav, landing, login).
 * Never use on invoice documents — see design spec-rev3 rule 15.
 * Light theme uses the transparent SVG (no opaque white box). Dark uses dark SVG.
 */
export default function Wordmark({
  className = 'h-8 w-auto',
  size = 'header',
}: {
  className?: string;
  /** header / compact ≈ 28px; hero ≈ 112px — height comes from className */
  size?: 'header' | 'hero' | 'compact';
}) {
  const base =
    size === 'compact'
      ? 'ursa-wordmark'
      : 'ursa-invoice-wordmark';
  const lightSrc = `/wordmark/${base}-light.svg`;
  const darkSrc = `/wordmark/${base}-dark.svg`;

  return (
    <span
      className={`wordmark inline-flex items-center flex-shrink-0 ${className}`}
      role="img"
      aria-label="Ursa Invoice"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={lightSrc} alt="" className="wordmark-light h-full w-auto" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={darkSrc} alt="" className="wordmark-dark h-full w-auto" />
    </span>
  );
}
