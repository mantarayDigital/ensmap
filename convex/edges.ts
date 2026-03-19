import { query, mutation } from './_generated/server';
import { v } from 'convex/values';

export const listAll = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query('edges').collect();
  },
});

export const addEdge = mutation({
  args: { fromEns: v.string(), toEns: v.string() },
  handler: async (ctx, { fromEns, toEns }) => {
    const norm = (s: string) => {
      const n = s.toLowerCase().trim();
      return n.endsWith('.eth') ? n : `${n}.eth`;
    };
    const from = norm(fromEns);
    const to = norm(toEns);
    if (from === to) throw new Error('Cannot connect a name to itself');

    const existing = await ctx.db
      .query('edges')
      .withIndex('by_from', (q) => q.eq('fromEns', from))
      .filter((q) => q.eq(q.field('toEns'), to))
      .first();
    if (existing) throw new Error('Connection already exists');

    await ctx.db.insert('edges', { fromEns: from, toEns: to, createdAt: Date.now() });

    // Ensure both nodes exist in nodes table with onGraph: true
    for (const name of [from, to]) {
      const node = await ctx.db
        .query('nodes')
        .withIndex('by_name', (q) => q.eq('ensName', name))
        .first();
      if (node) {
        if (!node.onGraph) await ctx.db.patch(node._id, { onGraph: true });
      } else {
        await ctx.db.insert('nodes', {
          ensName: name,
          exists: false,
          onGraph: true,
          lastFetched: 0,
          createdAt: Date.now(),
        });
      }
    }
  },
});

export const removeEdge = mutation({
  args: { id: v.id('edges') },
  handler: async (ctx, { id }) => {
    await ctx.db.delete(id);
  },
});

export const removeNodeWithEdges = mutation({
  args: { ensName: v.string() },
  handler: async (ctx, { ensName }) => {
    const norm = (s: string) => {
      const n = s.toLowerCase().trim();
      return n.endsWith('.eth') ? n : `${n}.eth`;
    };
    const name = norm(ensName);

    // Remove all edges where this node is fromEns
    const fromEdges = await ctx.db
      .query('edges')
      .withIndex('by_from', (q) => q.eq('fromEns', name))
      .collect();
    for (const e of fromEdges) await ctx.db.delete(e._id);

    // Remove all edges where this node is toEns
    const toEdges = await ctx.db
      .query('edges')
      .withIndex('by_to', (q) => q.eq('toEns', name))
      .collect();
    for (const e of toEdges) await ctx.db.delete(e._id);

    // Set onGraph to false instead of deleting — keeps cached profile
    const node = await ctx.db
      .query('nodes')
      .withIndex('by_name', (q) => q.eq('ensName', name))
      .first();
    if (node) await ctx.db.patch(node._id, { onGraph: false });
  },
});

export const clearAll = mutation({
  args: {},
  handler: async (ctx) => {
    const allEdges = await ctx.db.query('edges').collect();
    for (const e of allEdges) await ctx.db.delete(e._id);
    const allNodes = await ctx.db.query('nodes').collect();
    for (const n of allNodes) await ctx.db.delete(n._id);
  },
});

export const seedIfEmpty = mutation({
  args: {},
  handler: async (ctx) => {
    const count = await ctx.db.query('edges').collect();
    if (count.length > 0) return;

    const seeds = [
      { fromEns: 'vitalik.eth', toEns: 'balajis.eth' },
      { fromEns: 'vitalik.eth', toEns: 'nick.eth' },
      { fromEns: 'balajis.eth', toEns: 'cdixon.eth' },
      { fromEns: 'nick.eth', toEns: 'brantly.eth' },
      { fromEns: 'cdixon.eth', toEns: 'vitalik.eth' },
    ];
    const nodeNames = new Set<string>();
    for (const seed of seeds) {
      await ctx.db.insert('edges', { ...seed, createdAt: Date.now() });
      nodeNames.add(seed.fromEns);
      nodeNames.add(seed.toEns);
    }
    // Create node entries for all seeded names
    for (const name of nodeNames) {
      await ctx.db.insert('nodes', {
        ensName: name,
        exists: false,
        onGraph: true,
        lastFetched: 0,
        createdAt: Date.now(),
      });
    }
  },
});
