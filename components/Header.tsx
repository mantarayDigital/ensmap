'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function Header() {
  const pathname = usePathname();

  const navLink = (href: string, label: string) => {
    const isActive = href === '/' ? pathname === '/' : pathname.startsWith(href);
    return (
      <Link
        href={href}
        className={`text-[13px] font-medium tracking-wide transition-colors ${
          isActive
            ? 'text-text-dark'
            : 'text-gray-500 hover:text-text-dark'
        }`}
      >
        {label}
      </Link>
    );
  };

  return (
    <header
      className="fixed top-0 left-0 w-full z-50 bg-bg-header border-b border-border-light"
      style={{ height: 'var(--header-height)' }}
    >
      <div className="flex items-center justify-between w-full max-w-7xl mx-auto h-full px-6">
        <Link
          href="/"
          className="font-display text-[17px] font-bold italic text-text-dark tracking-tight"
        >
          ENSMap
        </Link>
        <nav className="flex items-center gap-5">
          {navLink('/', 'Search')}
          <div className="w-px h-[18px] bg-gray-300" />
          {navLink('/graph', 'Graph')}
        </nav>
      </div>
    </header>
  );
}
