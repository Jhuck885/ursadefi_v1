'use client';

import Link from 'next/link';
import WalletBox from '@/components/profile/WalletBox';
import { useAvatar } from '@/components/profile/useAvatar';
import { usePathname } from 'next/navigation';
import { Home, FileText, Users, BarChart3, Settings, User, LogOut, Receipt } from 'lucide-react';
import { useWallet } from '@/context/WalletContext';

const navItems = [
  { name: 'Dashboard', href: '/dashboard', icon: Home },
  { name: 'Invoices', href: '/invoices', icon: FileText },
  { name: 'Expenses', href: '/expenses', icon: Receipt },
  { name: 'Clients', href: '/clients', icon: Users },
  { name: 'Reports', href: '/reports', icon: BarChart3 },
  { name: 'Settings', href: '/settings', icon: Settings },
  { name: 'Profile', href: '/profile', icon: User },
];

export default function LeftSidebar() {
  const { wallet, disconnect, isConnected } = useWallet();
  const pathname = usePathname();
  const avatar = useAvatar(isConnected ? wallet?.address : null);

  const shortAddress = wallet?.address
    ? `${wallet.address.slice(0, 6)}...${wallet.address.slice(-4)}`
    : null;

  const isActive = (href: string) => pathname === href;

  return (
    <div className="flex flex-col h-full w-full text-[var(--text)]">
      <div className="p-6 border-b border-[var(--border)]">
        <WalletBox avatar={avatar} shortAddress={isConnected ? shortAddress : null} />
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4" aria-label="App">
        {navItems.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.name}
              href={item.href}
              className="side-item"
              aria-current={active ? 'page' : undefined}
            >
              <item.icon className="h-5 w-5 flex-none" aria-hidden="true" />
              <span>{item.name}</span>
            </Link>
          );
        })}
      </nav>

      <div className="space-y-2 border-t border-[var(--border)] px-3 py-4">
        {isConnected ? (
          <button
            onClick={disconnect}
            className="flex w-full items-center gap-3 rounded-[var(--r-sm)] border border-transparent px-3 py-2.5 text-sm font-medium text-[var(--danger)] transition-colors hover:border-[var(--danger-border)] hover:bg-[var(--danger-soft)]"
          >
            <LogOut className="w-5 h-5" />
            <span>Disconnect Wallet</span>
          </button>
        ) : (
          <div className="space-y-3 px-1">
            <div className="flex items-center gap-2 px-3 text-[13px] leading-5 text-[var(--text-2)]">
              <span className="h-2 w-2 rounded-full border border-[var(--border-strong)]" aria-hidden="true" />
              Wallet disconnected
            </div>
            <Link
              href="/"
              className="btn btn-sm btn-primary w-full"
            >
              Connect Wallet
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
