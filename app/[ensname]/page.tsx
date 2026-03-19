import Link from 'next/link';
import { resolveENS } from '@/lib/ens';
import { ENSProfileCard } from '@/components/ENSProfile';

export async function generateMetadata({ params }: { params: Promise<{ ensname: string }> }) {
  const { ensname } = await params;
  const profile = await resolveENS(decodeURIComponent(ensname));
  return {
    title: profile.exists
      ? `${profile.displayName || ensname} — ENSMap`
      : `Not Found — ENSMap`,
    description: profile.bio || `ENS profile for ${ensname}`,
    openGraph: {
      images: profile.avatar ? [profile.avatar] : [],
    },
  };
}

export default async function ProfilePage({ params }: { params: Promise<{ ensname: string }> }) {
  const { ensname } = await params;
  const name = decodeURIComponent(ensname);
  const profile = await resolveENS(name);

  return (
    <main className="flex-1 flex justify-center px-6 py-12">
      <div className="w-full max-w-[640px]">
        <Link
          href="/"
          className="flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary transition-colors mb-8"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
          Back to search
        </Link>

        {profile.exists ? (
          <ENSProfileCard profile={profile} />
        ) : (
          <NotFound name={name} />
        )}
      </div>
    </main>
  );
}

function NotFound({ name }: { name: string }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-20 relative overflow-hidden">
      <div className="absolute bottom-[-20px] left-1/2 -translate-x-1/2 text-[min(20vw,200px)] font-bold text-bg-card leading-[0.85] tracking-[-0.08em] select-none pointer-events-none">
        404
      </div>
      <div className="relative z-10">
        <h1 className="font-display text-[32px] font-bold mb-3">Name not found</h1>
        <p className="text-base text-text-secondary mb-8">
          No ENS profile found for{' '}
          <code className="bg-bg-card px-2 py-0.5 rounded text-[15px] break-all">{name}</code>
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-7 py-3 bg-text-primary text-bg-primary rounded-lg text-sm font-semibold hover:bg-gray-300 transition-colors"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          Search again
        </Link>
      </div>
    </div>
  );
}
