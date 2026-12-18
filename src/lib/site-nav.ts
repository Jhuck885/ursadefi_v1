/**
 * Public header links. Desktop nav and the mobile sheet both render this list.
 * The shell stays up on Ursa Invoice routes, including /pay/*.
 * /products/polaris-one renders its own shell. Pay-page response headers
 * live in next.config.mjs and are separate from this chrome.
 */
export const PUBLIC_NAV = [
  { href: '/products', label: 'Products' },
  { href: '/#how', label: 'How it works' },
  { href: '/faq', label: 'FAQ' },
  { href: '/blog', label: 'Blog' },
  { href: '/btc-sentiment', label: 'Fear & Greed' },
  { href: '/help', label: 'About' },
] as const;

export type PublicNavHref = (typeof PUBLIC_NAV)[number]['href'];

/** True when a header link is the page (or a page under Products). Hash links are never current. */
export function isNavCurrent(href: string, pathname: string | null | undefined): boolean {
  if (!pathname || href.includes('#')) return false;
  if (href === '/products') return pathname === '/products' || pathname.startsWith('/products/');
  return pathname === href;
}
