'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { navItems } from './LeftSidebar';

/** Mobile (<=700px) tab bar: the sidebar items, in sidebar order (rev2 §1.3/§4). */
export default function MobileTabBar() {
  const pathname = usePathname() || '';
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');
  return (
    <nav className="tabbar" aria-label="App">
      {navItems.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="tab-item"
          aria-current={isActive(item.href) ? 'page' : undefined}
        >
          <item.icon className="h-5 w-5 flex-none" aria-hidden="true" />
          <span>{item.name}</span>
        </Link>
      ))}
    </nav>
  );
}
