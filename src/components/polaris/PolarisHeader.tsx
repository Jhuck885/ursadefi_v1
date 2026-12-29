import Link from 'next/link';
import { POLARIS_SCHEMA_VERSION } from '@/lib/polaris/changelog';
import { polarisLinks } from '@/lib/polaris/routes';

type NavKey = 'terminal' | 'whitepaper' | 'verify' | 'compare' | 'trust';

type Props = {
  polarisHost: boolean;
  active: NavKey;
  statusLabel?: string;
};

/** Shared Bloomberg Terminal top navigation bar across all Polaris One pages. */
export default function PolarisHeader({ polarisHost, active, statusLabel }: Props) {
  const links = polarisLinks(polarisHost);
  const pill = statusLabel ?? `Verification API · v1 · Schema ${POLARIS_SCHEMA_VERSION}`;

  return (
    <header className="po-top">
      <Link className="po-brand" href={links.home} aria-label="Polaris One">
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <rect width="24" height="24" fill="#fb8b1e" />
          <path d="M12 3.5 14.2 9.2H20.2L15.4 12.7 17.2 18.6 12 15.2 6.8 18.6 8.6 12.7 3.8 9.2H9.8Z" fill="#000000" />
        </svg>
        <span className="po-word">POLARIS ONE</span>
      </Link>

      <nav className="po-nav" aria-label="Polaris One Navigation">
        {!polarisHost ? (
          <Link className="po-nav-link po-nav-parent" href="/products">
            ← All Products
          </Link>
        ) : null}
        <Link className={`po-nav-link${active === 'terminal' ? ' is-active' : ''}`} href={links.home}>
          Terminal
        </Link>
        <Link className={`po-nav-link${active === 'verify' ? ' is-active' : ''}`} href={links.verify}>
          Verify Receipt
        </Link>
        <Link className={`po-nav-link${active === 'compare' ? ' is-active' : ''}`} href={links.compare}>
          Compare
        </Link>
        <Link className={`po-nav-link${active === 'trust' ? ' is-active' : ''}`} href={links.trust}>
          Trust
        </Link>
        <Link className={`po-nav-link${active === 'whitepaper' ? ' is-active' : ''}`} href={links.whitepaper}>
          Whitepaper
        </Link>
      </nav>

      <div className="po-pills">
        <span className="po-pill-status">
          <span className="po-dot" aria-hidden="true" />
          {pill}
        </span>
        <Link className="po-pill-demo po-pill-link" href={links.pilot}>
          Pilot Access
        </Link>
      </div>
    </header>
  );
}
