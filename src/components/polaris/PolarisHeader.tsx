import Link from 'next/link';
import { POLARIS_SCHEMA_VERSION } from '@/lib/polaris/changelog';
import { polarisLinks } from '@/lib/polaris/routes';

type NavKey = 'terminal' | 'whitepaper' | 'verify' | 'compare' | 'trust';

type Props = {
  polarisHost: boolean;
  active: NavKey;
  statusLabel?: string;
};

/** Shared Linear-inspired sticky top navigation bar across all Polaris One pages. */
export default function PolarisHeader({ polarisHost, active, statusLabel }: Props) {
  const links = polarisLinks(polarisHost);
  const pill = statusLabel ?? `API v1 · ${POLARIS_SCHEMA_VERSION}`;

  return (
    <header className="po-top">
      <div className="po-top-inner">
        <Link className="po-brand" href={links.home} aria-label="Polaris One">
          <span className="po-brand-mark" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24">
              <path
                d="M12 2.5 14.5 9.1H21.2L15.8 13.1 17.8 19.7 12 15.8 6.2 19.7 8.2 13.1 2.8 9.1H9.5Z"
                fill="#f97316"
              />
            </svg>
          </span>
          <span className="po-word">Polaris One</span>
        </Link>

        <nav className="po-nav" aria-label="Polaris One Navigation">
          {!polarisHost ? (
            <Link className="po-nav-link po-nav-parent" href="/products">
              ← All Products
            </Link>
          ) : null}
          <Link className={`po-nav-link${active === 'terminal' ? ' is-active' : ''}`} href={links.home}>
            Sandbox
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
      </div>
    </header>
  );
}
