/**
 * Invoice /pay document footer — Designer spec-rev3:
 * bear (~16px) + exact casing "Powered By Ursa", centered, muted.
 * Wordmark never appears on invoice documents.
 */
export default function PoweredByUrsa({
  href = 'https://www.ursadefi.com/',
  className = '',
}: {
  href?: string;
  className?: string;
}) {
  return (
    <a
      href={href}
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      className={`powered-by ${className}`.trim()}
      aria-label="Powered By Ursa"
    >
      <span className="brand-mark powered-by-mark" aria-hidden="true" />
      <span>Powered By Ursa</span>
    </a>
  );
}
