# ENSMap

**Live:** [ensmap.vercel.app](https://ensmap.vercel.app)

An interactive social graph explorer for Ethereum Name Service (ENS) identities. Resolve ENS profiles, visualize connections between names, and manage a live, real-time graph — all from the browser.

## What It Does

- **ENS Profile Resolution** — Look up any `.eth` name and see their on-chain profile: avatar, bio, social links, wallet address. Server-side resolved for fast loads and SEO.
- **Interactive Graph Visualization** — Custom canvas renderer with force-directed physics, pan/zoom, semantic zoom with graph-based clustering (connected components via Union-Find).
- **Real-Time Collaboration** — Powered by Convex. Open two tabs, add a connection in one, watch it appear in the other instantly. No polling, no WebSockets to manage.
- **Graph Management** — Add nodes and connections via sidebar forms, search with quick-add, bulk import with progress tracking, or drag "+" handles between nodes on the canvas. All names are validated against the ENS registry before being added.
- **Profile Caching** — ENS profile data is cached in Convex with a 24-hour TTL. First lookup hits the chain, subsequent requests serve from cache.

## Architecture Decisions

### Why Convex over Django + PostgreSQL

The brief suggested Django/PostgreSQL. I chose Convex because:

1. **Real-time reactivity** — Graph updates propagate to all connected clients with zero polling. This is the core UX differentiator and would require WebSocket infrastructure on Django.
2. **Zero server provisioning** — No containers, no database migrations, no connection pooling. Scales to zero, globally distributed.
3. **Same relational capability** — For a simple edges + nodes schema, Convex provides everything PostgreSQL would, with built-in indexes and transactions.

Django would be the right call for complex auth flows, heavy server-side business logic, or teams already in the Python ecosystem.

### Why Custom Canvas over vis-network

I started with vis-network but replaced it with a custom canvas renderer to achieve:

- Semantic zoom with smooth transitions between detail levels
- Graph-based clustering that respects actual community structure (not spatial grids)
- Custom interaction patterns: directional "+" handles, edge deletion popups, drag-to-connect
- Full control over the rendering pipeline for the NS.com design language

### Why Next.js App Router

Server Components allow ENS resolution to run server-side — faster first load, better SEO, shareable profile URLs that render with OpenGraph metadata when shared on social media.

## Tech Stack

| Layer | Tech |
|-------|------|
| Framework | Next.js 14 (App Router) |
| Graph Rendering | Custom HTML5 Canvas with force-directed physics |
| Backend / DB | Convex (real-time, serverless) |
| ENS Resolution | ethers.js v6 via public RPC (publicnode.com) |
| Styling | Tailwind CSS, NS.com design system |
| Deployment | Vercel (frontend) + Convex Cloud (backend) |

## Known Limitations

### No Authentication (Intentional)

The graph is fully open — anyone can add or remove nodes and connections. This was a deliberate choice for the challenge environment to make exploration more fun and lower the barrier to interaction.

In production, authentication would be straightforward to add:

- **Convex Auth** with Google/GitHub OAuth for account creation
- **Wallet-based auth** (Sign-In with Ethereum) to link ENS names to user accounts
- **Ownership model** — only the creator of a node/connection can delete it
- **NS.com integration** — link with users' existing Namespace profiles for identity

### RPC Rate Limits

ENS resolution uses a public RPC endpoint. Under heavy load, requests may be throttled. The 24-hour cache layer mitigates this for repeat lookups, but first-time resolution of many names simultaneously (e.g., large bulk imports) can be slow.

### Desktop-Optimized

The graph interface is currently optimized for desktop. Mobile responsiveness has not been addressed yet — touch interactions (pinch-to-zoom, tap-to-select) and responsive sidebar layout would be needed for a proper mobile experience.

### UI Polish

Some minor visual tweaks and edge-case handling are expected due to time constraints. The focus was on shipping a functional, architecturally sound product over pixel-perfect polish.

### Single-Graph Model

Currently there's one shared graph for all users. A multi-graph model (personal graphs, team graphs, public/private visibility) would be a natural next step with auth in place.

## Getting Started

```bash
# Install dependencies
npm install

# Set up Convex (follow prompts to create a project)
npx convex dev

# Run the dev server
npm run dev
```

The app requires a `NEXT_PUBLIC_CONVEX_URL` environment variable, which `npx convex dev` sets automatically in `.env.local`.

## Deployment

```bash
# Deploy Convex backend
npx convex deploy

# Deploy to Vercel
vercel --prod
```

Make sure `NEXT_PUBLIC_CONVEX_URL` is set in Vercel's environment variables pointing to your Convex production deployment.
