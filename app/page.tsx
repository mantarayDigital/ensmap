'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { normalizeEns } from '@/lib/normalize';

const EXAMPLES = ['vitalik.eth', 'balajis.eth', 'cdixon.eth', 'nick.eth'];

export default function Home() {
  const [query, setQuery] = useState('');
  const router = useRouter();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = normalizeEns(query);
    if (name) {
      router.push(`/${encodeURIComponent(name)}`);
    }
  };

  return (
    <main className="flex flex-col items-center justify-center flex-1 px-6 py-12 text-center relative overflow-hidden">
      {/* Subtle grid background */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(rgba(63,63,70,0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(63,63,70,0.3) 1px, transparent 1px)',
          backgroundSize: '80px 80px',
          maskImage: 'radial-gradient(ellipse 60% 50% at 50% 50%, black 20%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 60% 50% at 50% 50%, black 20%, transparent 100%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center">
        <h1 className="font-display font-bold text-[50px] leading-[60px] md:text-6xl md:leading-[84px] lg:text-8xl lg:leading-[100px] tracking-tight mb-3">
          ENSMap
        </h1>
        <p className="text-text-secondary text-lg md:text-[22px] mb-12 md:mb-14">
          Explore Ethereum&apos;s social layer
        </p>

        {/* Search */}
        <form onSubmit={handleSubmit} className="relative w-full max-w-[520px] mb-8">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="vitalik.eth"
            autoComplete="off"
            spellCheck={false}
            className="w-full h-14 pl-5 pr-14 bg-bg-card border border-border rounded-lg text-text-primary font-body text-lg outline-none transition-colors focus:border-text-secondary placeholder:text-text-secondary"
          />
          <button
            type="submit"
            aria-label="Search"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center bg-text-primary rounded-md hover:bg-gray-300 transition-colors cursor-pointer"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-[18px] h-[18px] text-bg-primary"
            >
              <line x1="5" y1="12" x2="19" y2="12" />
              <polyline points="12 5 19 12 12 19" />
            </svg>
          </button>
        </form>

        {/* Examples */}
        <div className="flex items-center gap-2 flex-wrap justify-center">
          <span className="text-[13px] text-text-secondary mr-1">Try:</span>
          {EXAMPLES.map((name) => (
            <Link
              key={name}
              href={`/${name}`}
              className="inline-flex items-center h-8 px-3.5 border border-border rounded-full text-text-secondary text-sm font-medium hover:bg-bg-card hover:text-text-primary hover:border-text-secondary transition-colors"
            >
              {name}
            </Link>
          ))}
        </div>
      </div>

      {/* Footer */}
      <footer className="absolute bottom-6 text-[13px] text-text-secondary">
        Built on Ethereum &middot; Powered by ENS
      </footer>
    </main>
  );
}
