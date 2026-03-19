import { query, mutation } from './_generated/server';
import { v } from 'convex/values';

const norm = (s: string) => {
  const n = s.toLowerCase().trim();
  return n.endsWith('.eth') ? n : `${n}.eth`;
};

const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

export const listAll = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db
      .query('nodes')
      .withIndex('by_on_graph', (q) => q.eq('onGraph', true))
      .collect();
  },
});

export const getByName = query({
  args: { ensName: v.string() },
  handler: async (ctx, { ensName }) => {
    const name = norm(ensName);
    return await ctx.db
      .query('nodes')
      .withIndex('by_name', (q) => q.eq('ensName', name))
      .first();
  },
});

export const upsertProfile = mutation({
  args: {
    ensName: v.string(),
    address: v.optional(v.string()),
    avatar: v.optional(v.string()),
    displayName: v.optional(v.string()),
    bio: v.optional(v.string()),
    twitter: v.optional(v.string()),
    github: v.optional(v.string()),
    discord: v.optional(v.string()),
    email: v.optional(v.string()),
    website: v.optional(v.string()),
    telegram: v.optional(v.string()),
    exists: v.boolean(),
    onGraph: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const name = norm(args.ensName);
    const existing = await ctx.db
      .query('nodes')
      .withIndex('by_name', (q) => q.eq('ensName', name))
      .first();

    const profileData = {
      ensName: name,
      address: args.address ?? undefined,
      avatar: args.avatar ?? undefined,
      displayName: args.displayName ?? undefined,
      bio: args.bio ?? undefined,
      twitter: args.twitter ?? undefined,
      github: args.github ?? undefined,
      discord: args.discord ?? undefined,
      email: args.email ?? undefined,
      website: args.website ?? undefined,
      telegram: args.telegram ?? undefined,
      exists: args.exists,
      lastFetched: Date.now(),
    };

    if (existing) {
      await ctx.db.patch(existing._id, {
        ...profileData,
        // Only update onGraph if explicitly passed, otherwise keep current
        ...(args.onGraph !== undefined ? { onGraph: args.onGraph } : {}),
      });
      return existing._id;
    } else {
      return await ctx.db.insert('nodes', {
        ...profileData,
        onGraph: args.onGraph ?? false,
        createdAt: Date.now(),
      });
    }
  },
});

export const addNode = mutation({
  args: { ensName: v.string() },
  handler: async (ctx, { ensName }) => {
    const name = norm(ensName);
    if (!name) throw new Error('Name is required');

    const existing = await ctx.db
      .query('nodes')
      .withIndex('by_name', (q) => q.eq('ensName', name))
      .first();

    if (existing) {
      if (existing.onGraph) throw new Error('Node already on graph');
      // Re-add to graph
      await ctx.db.patch(existing._id, { onGraph: true });
      return;
    }

    await ctx.db.insert('nodes', {
      ensName: name,
      exists: false,
      onGraph: true,
      lastFetched: 0,
      createdAt: Date.now(),
    });
  },
});

export const removeNode = mutation({
  args: { id: v.id('nodes') },
  handler: async (ctx, { id }) => {
    // Set onGraph to false instead of deleting — keeps cache
    await ctx.db.patch(id, { onGraph: false });
  },
});

export const removeFromGraph = mutation({
  args: { ensName: v.string() },
  handler: async (ctx, { ensName }) => {
    const name = norm(ensName);
    const node = await ctx.db
      .query('nodes')
      .withIndex('by_name', (q) => q.eq('ensName', name))
      .first();
    if (node) {
      await ctx.db.patch(node._id, { onGraph: false });
    }
  },
});

export const isCacheFresh = query({
  args: { ensName: v.string() },
  handler: async (ctx, { ensName }) => {
    const name = norm(ensName);
    const node = await ctx.db
      .query('nodes')
      .withIndex('by_name', (q) => q.eq('ensName', name))
      .first();
    if (!node || node.lastFetched === 0) return false;
    return Date.now() - node.lastFetched < CACHE_TTL;
  },
});
