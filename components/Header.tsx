'use client';

import Image from 'next/image';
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
            ? 'text-text-primary'
            : 'text-text-secondary hover:text-text-primary'
        }`}
      >
        {label}
      </Link>
    );
  };

  return (
    <header
      className="fixed top-0 left-0 w-full z-50 bg-bg-primary/80 backdrop-blur-md border-b border-border/50"
      style={{ height: 'var(--header-height)' }}
    >
      <div className="flex items-center justify-between w-full max-w-7xl mx-auto h-full px-6">
        <Link
          href="/"
          className="flex items-center gap-2 font-display text-[17px] font-bold italic text-text-primary tracking-tight"
        >
          <Image src="/ns.svg" alt="NS" width={24} height={24} className="invert" />
          ENSMap
        </Link>
        <nav className="flex items-center gap-5">
          {navLink('/', 'Search')}
          <div className="w-px h-[18px] bg-border" />
          {navLink('/graph', 'Graph')}
        </nav>
      </div>
    </header>
  );
}
