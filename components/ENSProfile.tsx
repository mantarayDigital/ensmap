import Link from 'next/link';
import type { ENSProfile } from '@/lib/ens';
import { AvatarImage } from './AvatarImage';
import { DotPattern } from '@/components/ui/dot-pattern';
import { cn } from '@/lib/utils';

function truncateAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function AvatarFallback({ name }: { name: string }) {
  const hue = name.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) % 360;
  return (
    <div
      className="w-[120px] h-[120px] rounded-full flex items-center justify-center text-3xl font-bold text-white shrink-0"
      style={{ background: `linear-gradient(135deg, hsl(${hue}, 60%, 45%), hsl(${(hue + 60) % 360}, 70%, 55%))` }}
    >
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

interface SocialItemProps {
  href: string;
  icon: React.ReactNode;
  label: string;
}

function SocialItem({ href, icon, label }: SocialItemProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2.5 text-text-secondary text-sm hover:text-text-primary transition-colors min-w-0"
    >
      <span className="w-[18px] h-[18px] shrink-0 flex items-center justify-center">{icon}</span>
      <span className="truncate">{label}</span>
    </a>
  );
}

const TwitterIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z"/></svg>
);
const GithubIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65S8.93 17.38 9 18v4"/><path d="M9 18c-4.51 2-5-2-7-2"/></svg>
);
const GlobeIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
);
const DiscordIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
);
const MailIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
);
const TelegramIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/></svg>
);

export function ENSProfileCard({ profile }: { profile: ENSProfile }) {
  const socials: SocialItemProps[] = [];

  if (profile.twitter) {
    socials.push({
      href: `https://twitter.com/${profile.twitter}`,
      icon: <TwitterIcon />,
      label: `@${profile.twitter}`,
    });
  }
  if (profile.github) {
    socials.push({
      href: `https://github.com/${profile.github}`,
      icon: <GithubIcon />,
      label: profile.github,
    });
  }
  if (profile.website) {
    const url = profile.website.startsWith('http') ? profile.website : `https://${profile.website}`;
    socials.push({
      href: url,
      icon: <GlobeIcon />,
      label: profile.website.replace(/^https?:\/\//, ''),
    });
  }
  if (profile.discord) {
    socials.push({ href: '#', icon: <DiscordIcon />, label: profile.discord });
  }
  if (profile.email) {
    socials.push({
      href: `mailto:${profile.email}`,
      icon: <MailIcon />,
      label: profile.email,
    });
  }
  if (profile.telegram) {
    socials.push({
      href: `https://t.me/${profile.telegram}`,
      icon: <TelegramIcon />,
      label: profile.telegram,
    });
  }

  return (
    <div className="bg-bg-card border border-border rounded-xl p-10 max-sm:p-5 transition-colors hover:border-text-secondary relative overflow-hidden">
      {/* Dot pattern background */}
      <DotPattern
        cr={1}
        cx={1}
        cy={1}
        className={cn(
          'fill-text-secondary/30',
          '[mask-image:linear-gradient(to_left,white_30%,transparent_70%)]',
        )}
      />

      {/* Top: Avatar + Info */}
      <div className="relative z-10 flex items-start gap-6 mb-7 max-sm:flex-col max-sm:items-center max-sm:text-center">
        {profile.avatar ? (
          <AvatarImage src={profile.avatar} alt={`${profile.name} avatar`} fallbackName={profile.name} />
        ) : (
          <AvatarFallback name={profile.name} />
        )}
        <div className="flex-1 min-w-0 pt-1">
          <h1 className="font-display text-[28px] font-bold italic tracking-tight mb-1">{profile.name}</h1>
          {profile.displayName && (
            <p className="text-text-secondary text-base mb-2">{profile.displayName}</p>
          )}
          {profile.bio && (
            <p className="text-text-secondary text-[15px] leading-relaxed">{profile.bio}</p>
          )}
        </div>
      </div>

      {/* Socials */}
      {socials.length > 0 && (
        <div className="relative z-10">
          <div className="h-px bg-border my-6" />
          <div className="grid grid-cols-2 gap-3 gap-x-6 max-sm:grid-cols-1">
            {socials.map((s) => (
              <SocialItem key={s.label} {...s} />
            ))}
          </div>
        </div>
      )}

      {/* Wallet */}
      {profile.address && (
        <div className="relative z-10">
          <div className="h-px bg-border my-6" />
          <div>
            <p className="text-xs uppercase tracking-wide text-text-secondary font-semibold mb-2">
              Wallet Address
            </p>
            <div className="flex items-center gap-3 flex-wrap">
              <span
                className="text-[15px] font-mono tracking-wide"
                title={profile.address}
              >
                {truncateAddress(profile.address)}
              </span>
              <a
                href={`https://etherscan.io/address/${profile.address}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[13px] text-text-secondary hover:text-text-primary transition-colors inline-flex items-center gap-1"
              >
                Etherscan
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Graph CTA */}
      <Link
        href="/graph"
        className="relative z-10 inline-flex items-center gap-2 mt-7 px-6 py-3 bg-text-primary text-bg-primary rounded-lg text-sm font-semibold hover:bg-gray-300 transition-colors"
      >
        View in Graph
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
      </Link>
    </div>
  );
}
