import Link from 'next/link';

export default function Loading() {
  return (
    <main className="flex-1 flex justify-center px-6 py-12">
      <div className="w-full max-w-[640px]">
        <Link
          href="/graph"
          className="flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary transition-colors mb-8"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
          Back to graph
        </Link>

        <div className="bg-bg-card border border-border rounded-xl p-10 max-sm:p-5">
          {/* Avatar + Info skeleton */}
          <div className="flex items-start gap-6 mb-7 max-sm:flex-col max-sm:items-center">
            <div className="w-[120px] h-[120px] rounded-full skeleton-shimmer shrink-0" />
            <div className="flex-1 min-w-0 pt-1 max-sm:w-full">
              <div className="h-8 w-48 skeleton-shimmer rounded mb-3 max-sm:mx-auto" />
              <div className="h-4 w-32 skeleton-shimmer rounded mb-3 max-sm:mx-auto" />
              <div className="h-4 w-64 skeleton-shimmer rounded max-sm:mx-auto max-sm:w-full" />
            </div>
          </div>

          <div className="h-px bg-border my-6" />

          {/* Socials skeleton */}
          <div className="grid grid-cols-2 gap-3 gap-x-6 max-sm:grid-cols-1">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-2.5">
                <div className="w-[18px] h-[18px] rounded skeleton-shimmer" />
                <div className="h-4 w-28 skeleton-shimmer rounded" />
              </div>
            ))}
          </div>

          <div className="h-px bg-border my-6" />

          {/* Wallet skeleton */}
          <div>
            <div className="h-3 w-24 skeleton-shimmer rounded mb-3" />
            <div className="h-5 w-40 skeleton-shimmer rounded" />
          </div>

          {/* CTA skeleton */}
          <div className="h-11 w-36 skeleton-shimmer rounded-lg mt-7" />
        </div>
      </div>
    </main>
  );
}
