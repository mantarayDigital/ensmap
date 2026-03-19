import { NextRequest, NextResponse } from 'next/server';
import { ConvexHttpClient } from 'convex/browser';
import { resolveENS } from '@/lib/ens';
import { normalizeEns } from '@/lib/normalize';
import { api } from '@/convex/_generated/api';

const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

export async function GET(request: NextRequest) {
  const name = request.nextUrl.searchParams.get('name');
  if (!name) return NextResponse.json({ error: 'Missing name' }, { status: 400 });

  const normalized = normalizeEns(name);

  // Check Convex cache first
  const cached = await convex.query(api.nodes.getByName, { ensName: normalized });
  if (cached && cached.lastFetched > 0 && Date.now() - cached.lastFetched < CACHE_TTL) {
    return NextResponse.json({
      name: cached.ensName,
      address: cached.address ?? null,
      avatar: cached.avatar ?? null,
      displayName: cached.displayName ?? null,
      bio: cached.bio ?? null,
      twitter: cached.twitter ?? null,
      github: cached.github ?? null,
      discord: cached.discord ?? null,
      email: cached.email ?? null,
      website: cached.website ?? null,
      telegram: cached.telegram ?? null,
      exists: cached.exists,
    });
  }

  // Cache miss or stale — resolve from chain
  const profile = await resolveENS(normalized);

  // Store in Convex cache (fire and forget)
  convex.mutation(api.nodes.upsertProfile, {
    ensName: normalized,
    address: profile.address ?? undefined,
    avatar: profile.avatar ?? undefined,
    displayName: profile.displayName ?? undefined,
    bio: profile.bio ?? undefined,
    twitter: profile.twitter ?? undefined,
    github: profile.github ?? undefined,
    discord: profile.discord ?? undefined,
    email: profile.email ?? undefined,
    website: profile.website ?? undefined,
    telegram: profile.telegram ?? undefined,
    exists: profile.exists,
  }).catch(() => {});

  return NextResponse.json(profile);
}
