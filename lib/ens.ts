import { ethers } from 'ethers';
import { unstable_cache } from 'next/cache';

const provider = new ethers.JsonRpcProvider('https://ethereum-rpc.publicnode.com');

export interface ENSProfile {
  name: string;
  address: string | null;
  avatar: string | null;
  displayName: string | null;
  bio: string | null;
  twitter: string | null;
  github: string | null;
  discord: string | null;
  email: string | null;
  website: string | null;
  telegram: string | null;
  exists: boolean;
}

async function fetchENS(ensName: string): Promise<ENSProfile> {
  const empty: ENSProfile = {
    name: ensName,
    address: null,
    avatar: null,
    displayName: null,
    bio: null,
    twitter: null,
    github: null,
    discord: null,
    email: null,
    website: null,
    telegram: null,
    exists: false,
  };

  try {
    const address = await provider.resolveName(ensName);
    if (!address) return empty;

    const resolver = await provider.getResolver(ensName);
    if (!resolver) return { ...empty, address, exists: true };

    const [avatar, displayName, bio, twitter, github, discord, email, website, telegram] =
      await Promise.allSettled([
        resolver.getText('avatar'),
        resolver.getText('name'),
        resolver.getText('description'),
        resolver.getText('com.twitter'),
        resolver.getText('com.github'),
        resolver.getText('com.discord'),
        resolver.getText('email'),
        resolver.getText('url'),
        resolver.getText('org.telegram'),
      ]);

    const get = (r: PromiseSettledResult<string | null>) =>
      r.status === 'fulfilled' && r.value ? r.value : null;

    return {
      name: ensName,
      address,
      avatar: resolveAvatarUrl(get(avatar)),
      displayName: get(displayName),
      bio: get(bio),
      twitter: get(twitter),
      github: get(github),
      discord: get(discord),
      email: get(email),
      website: get(website),
      telegram: get(telegram),
      exists: true,
    };
  } catch {
    return empty;
  }
}

/**
 * Cached ENS resolution — revalidates every hour.
 * Uses Next.js unstable_cache for server-side caching.
 */
export const resolveENS = unstable_cache(
  fetchENS,
  ['ens-profile'],
  { revalidate: 3600 },
);

function resolveAvatarUrl(avatar: string | null): string | null {
  if (!avatar) return null;
  if (avatar.startsWith('ipfs://')) {
    return `https://ipfs.io/ipfs/${avatar.slice(7)}`;
  }
  if (avatar.startsWith('https://') || avatar.startsWith('http://')) {
    return avatar;
  }
  if (avatar.startsWith('eip155:')) {
    return `https://metadata.ens.domains/mainnet/avatar/${avatar}`;
  }
  return null;
}
