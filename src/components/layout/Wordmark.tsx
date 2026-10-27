/**
 * Ursa Invoice wordmark for app/site chrome only (header/nav, landing, login).
 * Never use on invoice documents — see design spec-rev3 rule 15.
 * Assets: public/wordmark/ursa-invoice-wordmark-{light,dark}-28.png (and -112 for large).
 */
export default function Wordmark({
  className = 'h-8 w-auto',
  size = 'header',
}: {
  className?: string;
  /** header = 28px tall PNGs; hero = 112px tall PNGs */
  size?: 'header' | 'hero' | 'compact';
}) {
  const base =
    size === 'compact'
      ? 'ursa-wordmark'
      : 'ursa-invoice-wordmark';
  const h = size === 'hero' ? '112' : '28';
  const lightSrc = `/wordmark/${base}-light-${h}.png`;
  const darkSrc = `/wordmark/${base}-dark-${h}.png`;

  return (
    <span
      className={`wordmark inline-flex items-center flex-shrink-0 ${className}`}
      role="img"
      aria-label="Ursa Invoice"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={lightSrc} alt="" className="wordmark-light h-full w-auto" height={Number(h)} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={darkSrc} alt="" className="wordmark-dark h-full w-auto" height={Number(h)} />
    </span>
  );
}
