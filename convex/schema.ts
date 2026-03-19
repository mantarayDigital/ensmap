import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export default defineSchema({
  edges: defineTable({
    fromEns: v.string(),
    toEns: v.string(),
    createdAt: v.number(),
  })
    .index('by_from', ['fromEns'])
    .index('by_to', ['toEns']),

  nodes: defineTable({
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
    onGraph: v.boolean(),
    lastFetched: v.number(),
    createdAt: v.number(),
  })
    .index('by_name', ['ensName'])
    .index('by_on_graph', ['onGraph']),
});
