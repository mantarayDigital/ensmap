'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useRouter } from 'next/navigation';
import type { Id } from '@/convex/_generated/dataModel';
import type { ENSProfile } from '@/lib/ens';

interface GNode {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  sz: number;
}

const HANDLE_OFFSET = 1.6; // multiplier of node radius for "+" handle position
const HANDLE_RADIUS = 7;

// Semantic zoom thresholds
const ZOOM_FULL = 0.7;     // labels + handles fully visible
const ZOOM_LABEL_FADE = 0.55; // labels start fading
const ZOOM_COMPACT = 0.4;  // cluster mode begins
const ZOOM_CLUSTER_FULL = 0.3; // clusters fully opaque, individual nodes gone

interface Cluster {
  cx: number;
  cy: number;
  count: number;
  nodes: GNode[];
  label: string; // most-connected node name
}

function buildClusters(nodes: GNode[], pairs: [string, string][]): Cluster[] {
  // Graph-based clustering using connected components (Union-Find)
  const nodeMap = new Map<string, GNode>();
  for (const n of nodes) nodeMap.set(n.id, n);

  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    // Path compression
    let c = x;
    while (c !== r) { const next = parent.get(c)!; parent.set(c, r); c = next; }
    return r;
  };
  const union = (a: string, b: string) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  for (const n of nodes) parent.set(n.id, n.id);
  for (const [a, b] of pairs) {
    if (parent.has(a) && parent.has(b)) union(a, b);
  }

  // Group nodes by their connected component
  const components = new Map<string, GNode[]>();
  for (const n of nodes) {
    const root = find(n.id);
    const arr = components.get(root);
    if (arr) arr.push(n);
    else components.set(root, [n]);
  }

  // Count connections per node for labeling
  const connCount = new Map<string, number>();
  for (const [a, b] of pairs) {
    connCount.set(a, (connCount.get(a) || 0) + 1);
    connCount.set(b, (connCount.get(b) || 0) + 1);
  }

  const clusters: Cluster[] = [];
  for (const members of components.values()) {
    let cx = 0, cy = 0;
    for (const n of members) { cx += n.x; cy += n.y; }
    cx /= members.length; cy /= members.length;

    // Pick the most-connected node as cluster label
    let best = members[0];
    let bestCount = connCount.get(best.id) || 0;
    for (let i = 1; i < members.length; i++) {
      const c = connCount.get(members[i].id) || 0;
      if (c > bestCount) { best = members[i]; bestCount = c; }
    }

    clusters.push({ cx, cy, count: members.length, nodes: members, label: best.id });
  }
  return clusters;
}

interface DragEdge {
  from: GNode;
  mx: number;
  my: number;
}

type SidebarTab = 'profile' | 'manage';

export function SocialGraph() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const edges = useQuery(api.edges.listAll);
  const standaloneNodes = useQuery(api.nodes.listAll);
  const addEdgeMut = useMutation(api.edges.addEdge);
  const removeEdgeMut = useMutation(api.edges.removeEdge);
  const addNodeMut = useMutation(api.nodes.addNode);
  const removeNodeMut = useMutation(api.nodes.removeNode);
  const removeNodeWithEdgesMut = useMutation(api.edges.removeNodeWithEdges);
  const router = useRouter();

  const nodesRef = useRef<GNode[]>([]);
  const edgePairsRef = useRef<[string, string][]>([]);
  const dragNodeRef = useRef<GNode | null>(null);
  const hovNodeRef = useRef<GNode | null>(null);
  const selNodeRef = useRef<GNode | null>(null);
  const dragEdgeRef = useRef<DragEdge | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const hovEdgeRef = useRef<number | null>(null);
  const selEdgeRef = useRef<number | null>(null); // selected edge for deletion
  const hovHandleRef = useRef<GNode | null>(null); // "+" handle hover
  const handleAngleRef = useRef(0); // angle from node center to handle
  const handlePersistRef = useRef<{ node: GNode; angle: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  // Pan/zoom state
  const panRef = useRef({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0, px: 0, py: 0 });
  const animRef = useRef<number>(0);
  // Smooth zoom animation target
  const zoomAnimRef = useRef<{ tx: number; ty: number; tz: number; active: boolean }>({ tx: 0, ty: 0, tz: 1, active: false });

  const [selectedProfile, setSelectedProfile] = useState<ENSProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<SidebarTab>('manage');

  // Add node state
  const [newNode, setNewNode] = useState('');
  const [nodeError, setNodeError] = useState('');
  const [nodeLoading, setNodeLoading] = useState(false);

  // Add edge state
  const [addFrom, setAddFrom] = useState('');
  const [addTo, setAddTo] = useState('');
  const [addError, setAddError] = useState('');
  const [addLoading, setAddLoading] = useState(false);

  // Selected edge popup
  const [edgePopup, setEdgePopup] = useState<{ idx: number; x: number; y: number } | null>(null);

  // Bulk import
  const [bulkInput, setBulkInput] = useState('');
  const [bulkError, setBulkError] = useState('');
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ phase: string; current: number; total: number } | null>(null);

  // Expanded nodes in sidebar
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());

  // Pending zoom — set when a node is added, consumed once the node appears in the graph
  const pendingZoomRef = useRef<string | null>(null);

  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchNotFound, setSearchNotFound] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchIdx, setSearchIdx] = useState(-1); // keyboard selection index

  // Normalize to ensure consistent keys
  const norm = (s: string) => {
    const n = s.toLowerCase().trim();
    return n.endsWith('.eth') ? n : `${n}.eth`;
  };

  // Sync edges + standalone nodes
  useEffect(() => {
    if (!edges) return;
    const pairs: [string, string][] = edges.map((e) => [norm(e.fromEns), norm(e.toEns)]);
    edgePairsRef.current = pairs;

    // Collect unique node IDs — edges first, then standalone (Set deduplicates)
    const nodeSet = new Set<string>();
    edges.forEach((e) => { nodeSet.add(norm(e.fromEns)); nodeSet.add(norm(e.toEns)); });
    standaloneNodes?.forEach((n) => nodeSet.add(norm(n.ensName)));

    const existing = new Map(nodesRef.current.map((n) => [n.id, n]));
    const canvas = canvasRef.current;
    const w = canvas?.width || 800;
    const h = canvas?.height || 600;

    const connectionCount = new Map<string, number>();
    edges.forEach((e) => {
      connectionCount.set(e.fromEns, (connectionCount.get(e.fromEns) || 0) + 1);
      connectionCount.set(e.toEns, (connectionCount.get(e.toEns) || 0) + 1);
    });

    nodesRef.current = Array.from(nodeSet).map((id) => {
      if (existing.has(id)) return existing.get(id)!;
      const count = connectionCount.get(id) || 0;
      const sz = Math.min(24, 14 + count * 2);
      return { id, x: w / 2 + (Math.random() - 0.5) * 200, y: h / 2 + (Math.random() - 0.5) * 200, vx: 0, vy: 0, sz };
    });

    // Auto-zoom to pending node after it appears in the graph
    if (pendingZoomRef.current) {
      const target = pendingZoomRef.current;
      const node = nodesRef.current.find((n) => n.id === target);
      if (node && canvasRef.current) {
        pendingZoomRef.current = null;
        const targetZoom = 1.5;
        zoomAnimRef.current = {
          tx: canvasRef.current.width / 2 - node.x * targetZoom,
          ty: canvasRef.current.height / 2 - node.y * targetZoom,
          tz: targetZoom,
          active: true,
        };
        selNodeRef.current = node;
      }
    }
  }, [edges, standaloneNodes]);

  const nodeAt = useCallback((x: number, y: number): GNode | null => {
    for (let i = nodesRef.current.length - 1; i >= 0; i--) {
      const n = nodesRef.current[i];
      if (Math.hypot(x - n.x, y - n.y) < n.sz + 9) return n;
    }
    return null;
  }, []);

  // Distance from point to line segment — for edge click detection
  const edgeAt = useCallback((mx: number, my: number): number | null => {
    const nodes = nodesRef.current;
    const pairs = edgePairsRef.current;
    for (let i = pairs.length - 1; i >= 0; i--) {
      const [a, b] = pairs[i];
      const na = nodes.find((n) => n.id === a);
      const nb = nodes.find((n) => n.id === b);
      if (!na || !nb) continue;
      const dx = nb.x - na.x, dy = nb.y - na.y;
      const len2 = dx * dx + dy * dy;
      if (len2 === 0) continue;
      const t = Math.max(0, Math.min(1, ((mx - na.x) * dx + (my - na.y) * dy) / len2));
      const projX = na.x + t * dx, projY = na.y + t * dy;
      if (Math.hypot(mx - projX, my - projY) < 6) return i;
    }
    return null;
  }, []);

  // Detect "+" handle hit — handle position follows mouse angle around node
  const handleAt = useCallback((mx: number, my: number): GNode | null => {
    // Check persisted handle first (it lingers after mouse leaves node)
    const persist = handlePersistRef.current;
    if (persist) {
      const dist = persist.node.sz * HANDLE_OFFSET;
      const hx = persist.node.x + Math.cos(persist.angle) * dist;
      const hy = persist.node.y + Math.sin(persist.angle) * dist;
      if (Math.hypot(mx - hx, my - hy) < HANDLE_RADIUS + 5) return persist.node;
    }
    for (const n of nodesRef.current) {
      const dist = n.sz * HANDLE_OFFSET;
      const hx = n.x + Math.cos(handleAngleRef.current) * dist;
      const hy = n.y + Math.sin(handleAngleRef.current) * dist;
      if (Math.hypot(mx - hx, my - hy) < HANDLE_RADIUS + 5) return n;
    }
    return null;
  }, []);

  const fetchProfile = useCallback(async (ensName: string) => {
    setProfileLoading(true);
    setPanelOpen(true);
    setActiveTab('profile');
    try {
      const res = await fetch(`/api/ens?name=${encodeURIComponent(ensName)}`);
      const data = await res.json();
      setSelectedProfile(data);
    } catch {
      setSelectedProfile(null);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  // Zoom + pan to center on a node
  const zoomToNode = useCallback((nodeId: string) => {
    const node = nodesRef.current.find((n) => n.id === norm(nodeId));
    if (!node || !canvasRef.current) return;
    const targetZoom = 1.5;
    zoomAnimRef.current = {
      tx: canvasRef.current.width / 2 - node.x * targetZoom,
      ty: canvasRef.current.height / 2 - node.y * targetZoom,
      tz: targetZoom,
      active: true,
    };
    selNodeRef.current = node;
    fetchProfile(node.id);
  }, [fetchProfile]);

  // Zoom to midpoint of an edge
  const zoomToEdge = useCallback((fromEns: string, toEns: string) => {
    const na = nodesRef.current.find((n) => n.id === norm(fromEns));
    const nb = nodesRef.current.find((n) => n.id === norm(toEns));
    if (!na || !nb || !canvasRef.current) return;
    const mx = (na.x + nb.x) / 2, my = (na.y + nb.y) / 2;
    const targetZoom = 1.5;
    zoomAnimRef.current = {
      tx: canvasRef.current.width / 2 - mx * targetZoom,
      ty: canvasRef.current.height / 2 - my * targetZoom,
      tz: targetZoom,
      active: true,
    };
  }, []);

  // Validate ENS name exists on-chain
  const validateEns = async (name: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/ens?name=${encodeURIComponent(norm(name))}`);
      const data = await res.json();
      return data.exists === true;
    } catch {
      return false;
    }
  };

  const handleAddNode = async (e: React.FormEvent) => {
    e.preventDefault();
    setNodeError('');
    if (!newNode.trim()) return;
    setNodeLoading(true);
    try {
      const exists = await validateEns(newNode.trim());
      if (!exists) {
        setNodeError(`${norm(newNode.trim())} not found on ENS`);
        return;
      }
      const nodeName = norm(newNode.trim());
      await addNodeMut({ ensName: newNode.trim() });
      pendingZoomRef.current = nodeName;
      setNewNode('');
    } catch (err: unknown) {
      setNodeError(err instanceof Error ? err.message : 'Failed to add node');
    } finally {
      setNodeLoading(false);
    }
  };

  const handleAddEdge = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError('');
    if (!addFrom.trim() || !addTo.trim()) return;
    setAddLoading(true);
    try {
      const [fromExists, toExists] = await Promise.all([
        validateEns(addFrom.trim()),
        validateEns(addTo.trim()),
      ]);
      const missing: string[] = [];
      if (!fromExists) missing.push(norm(addFrom.trim()));
      if (!toExists) missing.push(norm(addTo.trim()));
      if (missing.length > 0) {
        setAddError(`Not found on ENS: ${missing.join(', ')}`);
        return;
      }
      const edgeFromName = norm(addFrom.trim());
      await addEdgeMut({ fromEns: addFrom.trim(), toEns: addTo.trim() });
      pendingZoomRef.current = edgeFromName;
      setAddFrom('');
      setAddTo('');
    } catch (err: unknown) {
      setAddError(err instanceof Error ? err.message : 'Failed to add');
    } finally {
      setAddLoading(false);
    }
  };

  const handleRemoveEdge = async (id: Id<'edges'>) => {
    try { await removeEdgeMut({ id }); } catch { /* ignore */ }
  };

  const handleRemoveNode = async (id: Id<'nodes'>) => {
    try { await removeNodeMut({ id }); } catch { /* ignore */ }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError('');
    if (!searchQuery.trim()) return;
    const q = norm(searchQuery.trim());
    const node = nodesRef.current.find((n) => n.id === q);
    if (node) {
      setSearchNotFound(false);
      zoomToNode(q);
    } else {
      setSearchNotFound(true);
    }
  };

  const [searchError, setSearchError] = useState('');

  const handleSearchAddNode = async () => {
    if (!searchQuery.trim()) return;
    setSearchError('');
    setNodeLoading(true);
    try {
      const exists = await validateEns(searchQuery.trim());
      if (!exists) {
        setSearchError(`${norm(searchQuery.trim())} not found on ENS`);
        return;
      }
      const searchNodeName = norm(searchQuery.trim());
      await addNodeMut({ ensName: searchQuery.trim() });
      pendingZoomRef.current = searchNodeName;
      setSearchNotFound(false);
      setSearchQuery('');
      setSearchError('');
    } catch { /* ignore */ }
    finally { setNodeLoading(false); }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const resize = () => { canvas.width = wrap.offsetWidth; canvas.height = wrap.offsetHeight; };
    resize();
    window.addEventListener('resize', resize);
    const ctx = canvas.getContext('2d')!;

    // Convert screen coords to world coords (accounting for pan/zoom)
    const toWorld = (sx: number, sy: number) => ({
      x: (sx - panRef.current.x) / zoomRef.current,
      y: (sy - panRef.current.y) / zoomRef.current,
    });

    const isClusterMode = () => zoomRef.current < ZOOM_COMPACT;

    // Find cluster at world coords
    const clusterAt = (mx: number, my: number): Cluster | null => {
      if (!isClusterMode()) return null;
      const clusters = buildClusters(nodesRef.current, edgePairsRef.current);
      for (const c of clusters) {
        if (c.count <= 1) continue;
        const r = Math.max(22, 14 + Math.sqrt(c.count) * 8);
        if (Math.hypot(mx - c.cx, my - c.cy) < r + 5) return c;
      }
      return null;
    };

    const onMouseMove = (e: MouseEvent) => {
      const b = canvas.getBoundingClientRect();
      const sx = e.clientX - b.left, sy = e.clientY - b.top;
      const { x: mx, y: my } = toWorld(sx, sy);

      if (isPanningRef.current) {
        panRef.current.x = sx - panStartRef.current.px;
        panRef.current.y = sy - panStartRef.current.py;
        canvas.style.cursor = 'grabbing';
        return;
      }

      // In cluster mode, only allow panning + cluster hover
      if (isClusterMode()) {
        hovNodeRef.current = null;
        hovEdgeRef.current = null;
        hovHandleRef.current = null;
        const c = clusterAt(mx, my);
        canvas.style.cursor = c ? 'pointer' : 'grab';
        return;
      }

      if (dragEdgeRef.current) {
        dragEdgeRef.current.mx = mx;
        dragEdgeRef.current.my = my;
        hovNodeRef.current = nodeAt(mx, my);
        canvas.style.cursor = hovNodeRef.current && hovNodeRef.current !== dragEdgeRef.current.from ? 'copy' : 'crosshair';
        return;
      }

      if (dragNodeRef.current) {
        dragNodeRef.current.x = mx;
        dragNodeRef.current.y = my;
        dragNodeRef.current.vx = 0;
        dragNodeRef.current.vy = 0;
        return;
      }

      // Check "+" handle first (may be persisting from previous hover)
      const handle = handleAt(mx, my);
      hovHandleRef.current = handle;
      if (handle) {
        hovNodeRef.current = null;
        hovEdgeRef.current = null;
        canvas.style.cursor = 'crosshair';
        return;
      }

      hovNodeRef.current = nodeAt(mx, my);
      if (hovNodeRef.current) {
        // Compute angle from node center to mouse — handle appears in that direction
        const angle = Math.atan2(my - hovNodeRef.current.y, mx - hovNodeRef.current.x);
        handleAngleRef.current = angle;

        // Clear any persistence timer and set up new one for this node
        if (handlePersistRef.current?.timer) clearTimeout(handlePersistRef.current.timer);
        handlePersistRef.current = { node: hovNodeRef.current, angle, timer: setTimeout(() => { handlePersistRef.current = null; }, 600) };

        hovEdgeRef.current = null;
        canvas.style.cursor = 'pointer';
      } else {
        hovEdgeRef.current = edgeAt(mx, my);
        canvas.style.cursor = hovEdgeRef.current !== null ? 'pointer' : 'grab';
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      const b = canvas.getBoundingClientRect();
      const sx = e.clientX - b.left, sy = e.clientY - b.top;
      const { x: mx, y: my } = toWorld(sx, sy);

      // Dismiss edge popup on any click
      setEdgePopup(null);
      selEdgeRef.current = null;

      // In cluster mode, only allow panning (cluster click handled in mouseUp)
      if (isClusterMode()) {
        isPanningRef.current = true;
        panStartRef.current = { x: sx, y: sy, px: sx - panRef.current.x, py: sy - panRef.current.y };
        return;
      }

      // Check "+" handle first → start edge creation immediately
      const handle = handleAt(mx, my);
      if (handle) {
        dragEdgeRef.current = { from: handle, mx, my };
        if (handlePersistRef.current?.timer) clearTimeout(handlePersistRef.current.timer);
        handlePersistRef.current = null;
        canvas.style.cursor = 'crosshair';
        return;
      }

      const n = nodeAt(mx, my);
      if (n) {
        dragNodeRef.current = n;
        dragStartRef.current = { x: mx, y: my };
      } else {
        // Start panning if clicking empty space
        isPanningRef.current = true;
        panStartRef.current = { x: sx, y: sy, px: sx - panRef.current.x, py: sy - panRef.current.y };
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      const b = canvas.getBoundingClientRect();
      const sx = e.clientX - b.left, sy = e.clientY - b.top;
      const { x: mx, y: my } = toWorld(sx, sy);

      if (isPanningRef.current) {
        isPanningRef.current = false;
        canvas.style.cursor = 'grab';
        // Check if this was a click (not a drag)
        const panDist = Math.hypot(sx - panStartRef.current.x, sy - panStartRef.current.y);
        if (panDist < 5) {
          if (isClusterMode()) {
            const c = clusterAt(mx, my);
            if (c) {
              const targetZoom = 1.5;
              const cw = canvas.width, ch = canvas.height;
              zoomAnimRef.current = {
                tx: cw / 2 - c.cx * targetZoom,
                ty: ch / 2 - c.cy * targetZoom,
                tz: targetZoom,
                active: true,
              };
            }
          } else {
            // Edge click detection — this was a click on empty space
            const ei = edgeAt(mx, my);
            if (ei !== null) {
              selEdgeRef.current = ei;
              setEdgePopup({ idx: ei, x: sx, y: sy });
            }
          }
        }
        return;
      }

      if (dragEdgeRef.current) {
        const target = nodeAt(mx, my);
        if (target && target !== dragEdgeRef.current.from) {
          addEdgeMut({ fromEns: dragEdgeRef.current.from.id, toEns: target.id }).catch(() => {});
        }
        dragEdgeRef.current = null;
        dragStartRef.current = null;
        canvas.style.cursor = 'grab';
        return;
      }

      const n = nodeAt(mx, my);
      if (n && dragNodeRef.current === n) {
        const start = dragStartRef.current;
        if (!start || Math.hypot(mx - start.x, my - start.y) <= 5) {
          if (selNodeRef.current?.id === n.id) {
            selNodeRef.current = null;
            setPanelOpen(false);
            setSelectedProfile(null);
          } else {
            selNodeRef.current = n;
            fetchProfile(n.id);
          }
        }
      } else if (!dragNodeRef.current) {
        // Edge clicked → show delete popup
        const ei = edgeAt(mx, my);
        if (ei !== null) {
          selEdgeRef.current = ei;
          setEdgePopup({ idx: ei, x: sx, y: sy });
        }
      }
      dragNodeRef.current = null;
      dragStartRef.current = null;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const b = canvas.getBoundingClientRect();
      const sx = e.clientX - b.left, sy = e.clientY - b.top;
      const oldZoom = zoomRef.current;
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      const newZoom = Math.max(0.3, Math.min(3, oldZoom * delta));
      // Zoom toward mouse position
      panRef.current.x = sx - (sx - panRef.current.x) * (newZoom / oldZoom);
      panRef.current.y = sy - (sy - panRef.current.y) * (newZoom / oldZoom);
      zoomRef.current = newZoom;
    };

    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    function simulate() {
      const w = canvas!.width, h = canvas!.height, cx = w / 2, cy = h / 2;
      const nodes = nodesRef.current, pairs = edgePairsRef.current;

      nodes.forEach((n) => {
        if (n === dragNodeRef.current) return;
        n.vx += (cx - n.x) * 0.0015;
        n.vy += (cy - n.y) * 0.0015;
        nodes.forEach((o) => {
          if (o === n) return;
          const dx = n.x - o.x, dy = n.y - o.y, d = Math.max(Math.hypot(dx, dy), 1), f = 5500 / (d * d);
          n.vx += (dx / d) * f; n.vy += (dy / d) * f;
        });
        n.vx *= 0.86; n.vy *= 0.86;
        n.x += n.vx; n.y += n.vy;
      });

      pairs.forEach(([a, b]) => {
        const na = nodes.find((n) => n.id === a), nb = nodes.find((n) => n.id === b);
        if (!na || !nb) return;
        const dx = nb.x - na.x, dy = nb.y - na.y, d = Math.max(Math.hypot(dx, dy), 1);
        const f = (d - 165) * 0.024, fx = (dx / d) * f, fy = (dy / d) * f;
        if (na !== dragNodeRef.current) { na.vx += fx; na.vy += fy; }
        if (nb !== dragNodeRef.current) { nb.vx -= fx; nb.vy -= fy; }
      });
    }

    function draw(t: number) {
      const w = canvas!.width, h = canvas!.height;
      const nodes = nodesRef.current, pairs = edgePairsRef.current;
      const hov = hovNodeRef.current, sel = selNodeRef.current;
      const pan = panRef.current, zoom = zoomRef.current;

      ctx.fillStyle = '#131316'; ctx.fillRect(0, 0, w, h);

      // Apply pan/zoom transform
      ctx.save();
      ctx.translate(pan.x, pan.y);
      ctx.scale(zoom, zoom);

      // Grid in world space — covers full visible area
      const gridSize = 80;
      const visLeft = -pan.x / zoom;
      const visTop = -pan.y / zoom;
      const visRight = visLeft + w / zoom;
      const visBottom = visTop + h / zoom;
      const gx0 = Math.floor(visLeft / gridSize) * gridSize;
      const gy0 = Math.floor(visTop / gridSize) * gridSize;
      const gx1 = Math.ceil(visRight / gridSize) * gridSize;
      const gy1 = Math.ceil(visBottom / gridSize) * gridSize;
      ctx.strokeStyle = 'rgba(63,63,70,0.3)'; ctx.lineWidth = 0.5 / zoom;
      for (let x = gx0; x <= gx1; x += gridSize) { ctx.beginPath(); ctx.moveTo(x, gy0); ctx.lineTo(x, gy1); ctx.stroke(); }
      for (let y = gy0; y <= gy1; y += gridSize) { ctx.beginPath(); ctx.moveTo(gx0, y); ctx.lineTo(gx1, y); ctx.stroke(); }

      // ── Smooth transition alphas ──
      // Label alpha: full at ZOOM_FULL, fades to 0 at ZOOM_LABEL_FADE
      const labelAlpha = Math.max(0, Math.min(1, (zoom - ZOOM_LABEL_FADE) / (ZOOM_FULL - ZOOM_LABEL_FADE)));
      // Cluster alpha: 0 at ZOOM_COMPACT, full at ZOOM_CLUSTER_FULL
      const clusterAlpha = Math.max(0, Math.min(1, (ZOOM_COMPACT - zoom) / (ZOOM_COMPACT - ZOOM_CLUSTER_FULL)));
      // Individual node alpha: full above ZOOM_COMPACT, fades as clusters appear
      const nodeAlpha = 1 - clusterAlpha * 0.7; // nodes never fully disappear
      const showClusters = zoom < ZOOM_COMPACT;
      const showHandles = zoom >= ZOOM_FULL;

      // ── Draw edges (always visible, fade slightly in cluster mode) ──
      ctx.globalAlpha = showClusters ? Math.max(0.15, nodeAlpha * 0.5) : 1;
      const hovEi = hovEdgeRef.current;
      pairs.forEach(([a, b], i) => {
        const na = nodes.find((n) => n.id === a), nb = nodes.find((n) => n.id === b);
        if (!na || !nb) return;
        const ref = hov?.id || sel?.id, active = ref && (a === ref || b === ref);
        const isHovEdge = hovEi === i && !hov;
        if (isHovEdge) {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = 'rgba(239,68,68,0.2)'; ctx.lineWidth = 6;
          ctx.beginPath(); ctx.moveTo(na.x, na.y); ctx.lineTo(nb.x, nb.y); ctx.stroke();
          ctx.strokeStyle = 'rgba(239,68,68,0.7)'; ctx.lineWidth = 1.5;
          ctx.globalAlpha = showClusters ? Math.max(0.15, nodeAlpha * 0.5) : 1;
        } else if (active) {
          ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(na.x, na.y); ctx.lineTo(nb.x, nb.y); ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1;
        } else { ctx.strokeStyle = '#3F3F46'; ctx.lineWidth = 0.75; }
        ctx.beginPath(); ctx.moveTo(na.x, na.y); ctx.lineTo(nb.x, nb.y); ctx.stroke();
      });
      ctx.globalAlpha = 1;

      // ── Drag edge preview ──
      const de = dragEdgeRef.current;
      if (de) {
        const target = hovNodeRef.current, validTarget = target && target !== de.from;
        ctx.strokeStyle = validTarget ? 'rgba(160,160,171,0.3)' : 'rgba(255,255,255,0.1)'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(de.from.x, de.from.y); ctx.lineTo(de.mx, de.my); ctx.stroke();
        ctx.strokeStyle = validTarget ? '#A0A0AB' : 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.moveTo(de.from.x, de.from.y); ctx.lineTo(de.mx, de.my); ctx.stroke();
        ctx.setLineDash([]);
        const angle = Math.atan2(de.my - de.from.y, de.mx - de.from.x);
        ctx.fillStyle = validTarget ? '#A0A0AB' : 'rgba(255,255,255,0.4)';
        ctx.beginPath(); ctx.moveTo(de.mx, de.my);
        ctx.lineTo(de.mx - 10 * Math.cos(angle - 0.4), de.my - 10 * Math.sin(angle - 0.4));
        ctx.lineTo(de.mx - 10 * Math.cos(angle + 0.4), de.my - 10 * Math.sin(angle + 0.4));
        ctx.closePath(); ctx.fill();
      }

      // ── Individual nodes (fade with nodeAlpha in transition zone) ──
      ctx.globalAlpha = nodeAlpha;
      nodes.forEach((n) => {
        const r = n.sz, isHov = hov?.id === n.id, isSel = sel?.id === n.id;
        const ref = hov?.id || sel?.id;
        const isRel = ref && ref !== n.id && pairs.some(([a, b]) => (a === ref && b === n.id) || (b === ref && a === n.id));
        const isDragTarget = de && hovNodeRef.current?.id === n.id && n !== de.from;

        if (isSel) {
          const g = ctx.createRadialGradient(n.x, n.y, r * 0.5, n.x, n.y, r * 3.5);
          g.addColorStop(0, 'rgba(255,255,255,0.07)'); g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(n.x, n.y, r * 3.5, 0, Math.PI * 2); ctx.fill();
        }
        if (isDragTarget) {
          const g = ctx.createRadialGradient(n.x, n.y, r * 0.5, n.x, n.y, r * 3);
          g.addColorStop(0, 'rgba(99,102,241,0.15)'); g.addColorStop(1, 'rgba(99,102,241,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(n.x, n.y, r * 3, 0, Math.PI * 2); ctx.fill();
        }

        const nr = r * (isHov || isSel || isDragTarget ? 1.22 : isRel ? 1.08 : 1);
        ctx.fillStyle = isSel ? '#fff' : isHov ? '#e5e7eb' : isDragTarget ? '#312e81' : isRel ? '#27272a' : '#1a1a25';
        ctx.strokeStyle = isSel || isHov ? '#fff' : isDragTarget ? '#A0A0AB' : isRel ? '#A0A0AB' : '#3F3F46';
        ctx.lineWidth = isSel || isDragTarget ? 2 : 1;
        ctx.beginPath(); ctx.arc(n.x, n.y, nr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        ctx.fillStyle = isSel || isHov ? '#131316' : '#A0A0AB';
        ctx.beginPath(); ctx.arc(n.x, n.y, nr * 0.22, 0, Math.PI * 2); ctx.fill();

        // Labels fade smoothly
        if (labelAlpha > 0.01) {
          ctx.globalAlpha = labelAlpha * nodeAlpha;
          ctx.textAlign = 'center';
          ctx.font = isSel || isHov ? '500 10px Inter, sans-serif' : '400 10px Inter, sans-serif';
          ctx.fillStyle = isSel || isHov ? '#fff' : isRel ? '#A0A0AB' : '#52525b';
          ctx.fillText(n.id.replace('.eth', ''), n.x, n.y + nr + 14);
          ctx.globalAlpha = nodeAlpha;
        }

        // "+" handle on hovered/selected nodes at full zoom
        const showForPersist = handlePersistRef.current?.node.id === n.id;
        if (showHandles && (isHov || isSel || showForPersist)) {
          ctx.globalAlpha = 1;
          // Use dynamic angle: current for hovered, persisted for lingering
          const angle = isHov ? handleAngleRef.current : (showForPersist ? handlePersistRef.current!.angle : handleAngleRef.current);
          const dist = r * HANDLE_OFFSET;
          const hx = n.x + Math.cos(angle) * dist;
          const hy = n.y + Math.sin(angle) * dist;
          const isHandleHov = hovHandleRef.current?.id === n.id;
          ctx.fillStyle = isHandleHov ? '#3F3F46' : '#27272a';
          ctx.strokeStyle = isHandleHov ? '#ffffff' : '#A0A0AB';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(hx, hy, HANDLE_RADIUS, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = isHandleHov ? '#fff' : '#A0A0AB';
          ctx.font = 'bold 11px Inter, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('+', hx, hy + 0.5);
          ctx.textBaseline = 'alphabetic';
          ctx.globalAlpha = nodeAlpha;
        }
      });
      ctx.globalAlpha = 1;

      // ── Cluster bubbles (fade in smoothly) ──
      if (showClusters && clusterAlpha > 0.01) {
        ctx.globalAlpha = clusterAlpha;
        const clusters = buildClusters(nodes, pairs);

        // Build cluster lookup for inter-cluster edges
        const nodeToCluster = new Map<string, Cluster>();
        for (const c of clusters) for (const n of c.nodes) nodeToCluster.set(n.id, c);

        // Inter-cluster edges
        const drawnClusterEdges = new Set<string>();
        pairs.forEach(([a, b]) => {
          const ca = nodeToCluster.get(a), cb = nodeToCluster.get(b);
          if (!ca || !cb || ca === cb) return;
          const key = ca.cx < cb.cx ? `${ca.cx},${ca.cy}-${cb.cx},${cb.cy}` : `${cb.cx},${cb.cy}-${ca.cx},${ca.cy}`;
          if (drawnClusterEdges.has(key)) return;
          drawnClusterEdges.add(key);
          ctx.strokeStyle = '#3F3F46'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(ca.cx, ca.cy); ctx.lineTo(cb.cx, cb.cy); ctx.stroke();
        });

        // Draw cluster bubbles — same aesthetic as nodes
        for (const c of clusters) {
          if (c.count <= 1) continue;
          const r = Math.max(22, 14 + Math.sqrt(c.count) * 8);

          // Soft glow
          const g = ctx.createRadialGradient(c.cx, c.cy, r * 0.3, c.cx, c.cy, r * 2.5);
          g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.cx, c.cy, r * 2.5, 0, Math.PI * 2); ctx.fill();

          // Circle — #1a1a25 fill, #3F3F46 border (matches nodes)
          ctx.fillStyle = '#1a1a25';
          ctx.strokeStyle = '#3F3F46';
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(c.cx, c.cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

          // Count number — centered, prominent
          const fontSize = Math.max(12, Math.min(20, r * 0.55));
          ctx.fillStyle = '#fff';
          ctx.font = `bold ${fontSize}px Inter, sans-serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(c.count), c.cx, c.cy);
          ctx.textBaseline = 'alphabetic';

          // Label below — most connected node name
          ctx.font = '500 10px Inter, sans-serif'; ctx.fillStyle = '#52525b';
          ctx.textAlign = 'center';
          ctx.fillText(c.label.replace('.eth', ''), c.cx, c.cy + r + 14);
        }
        ctx.globalAlpha = 1;
      }

      // Restore transform before drawing HUD
      ctx.restore();

      ctx.textAlign = 'center'; ctx.font = '600 9px Inter, sans-serif'; ctx.fillStyle = '#3F3F46';
      ctx.fillText('CLICK NODE TO VIEW · + TO CONNECT · CLICK EDGE TO REMOVE', w / 2, h - 14);
    }

    function loop(ts: number) {
      // Smooth zoom animation
      const za = zoomAnimRef.current;
      if (za.active) {
        const ease = 0.12;
        panRef.current.x += (za.tx - panRef.current.x) * ease;
        panRef.current.y += (za.ty - panRef.current.y) * ease;
        zoomRef.current += (za.tz - zoomRef.current) * ease;
        if (Math.abs(zoomRef.current - za.tz) < 0.005 &&
            Math.abs(panRef.current.x - za.tx) < 1 &&
            Math.abs(panRef.current.y - za.ty) < 1) {
          zoomRef.current = za.tz;
          panRef.current.x = za.tx;
          panRef.current.y = za.ty;
          za.active = false;
        }
      }
      simulate(); draw(ts / 1000); animRef.current = requestAnimationFrame(loop);
    }
    animRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animRef.current);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mousedown', onMouseDown);
      canvas.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [nodeAt, edgeAt, handleAt, addEdgeMut, fetchProfile, edges, removeEdgeMut]);

  if (!edges) {
    return (
      <div ref={wrapRef} className="absolute inset-0 flex items-center justify-center bg-[#131316]">
        <div className="text-text-secondary text-sm animate-pulse">Loading graph...</div>
      </div>
    );
  }

  const nodeCount = new Set([
    ...edges.flatMap((e) => [norm(e.fromEns), norm(e.toEns)]),
    ...(standaloneNodes?.map((n) => norm(n.ensName)) || []),
  ]).size;

  return (
    <>
      <div ref={wrapRef} className="absolute inset-0">
        <canvas ref={canvasRef} className="w-full h-full" />
      </div>

      {/* Stats — top left */}
      <div className="absolute top-4 left-6 flex items-center gap-5 z-10 bg-[#131316]/80 backdrop-blur-sm rounded-lg px-4 py-2.5 border border-border/50">
        <div>
          <div className="text-xl font-bold italic text-white leading-none">{nodeCount}</div>
          <div className="text-[9px] font-semibold tracking-[0.16em] text-text-secondary uppercase mt-0.5">Nodes</div>
        </div>
        <div className="w-px h-6 bg-border" />
        <div>
          <div className="text-xl font-bold italic text-white leading-none">{edges.length}</div>
          <div className="text-[9px] font-semibold tracking-[0.16em] text-text-secondary uppercase mt-0.5">Edges</div>
        </div>
      </div>

      {/* Recenter + zoom controls — bottom right */}
      <div className="absolute bottom-6 right-6 z-10 flex items-center gap-1.5">
        <button
          onClick={() => { zoomRef.current = Math.min(3, zoomRef.current * 1.3); }}
          className="w-8 h-8 flex items-center justify-center bg-[#131316]/80 backdrop-blur-sm border border-border/50 rounded-md text-text-secondary hover:text-text-primary hover:border-text-secondary transition-colors cursor-pointer text-sm font-bold"
          title="Zoom in"
        >+</button>
        <button
          onClick={() => { zoomRef.current = Math.max(0.3, zoomRef.current * 0.7); }}
          className="w-8 h-8 flex items-center justify-center bg-[#131316]/80 backdrop-blur-sm border border-border/50 rounded-md text-text-secondary hover:text-text-primary hover:border-text-secondary transition-colors cursor-pointer text-sm font-bold"
          title="Zoom out"
        >−</button>
        <button
          onClick={() => { zoomAnimRef.current = { tx: 0, ty: 0, tz: 1, active: true }; }}
          className="w-8 h-8 flex items-center justify-center bg-[#131316]/80 backdrop-blur-sm border border-border/50 rounded-md text-text-secondary hover:text-text-primary hover:border-text-secondary transition-colors cursor-pointer"
          title="Recenter view"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M3 12h3m12 0h3M12 3v3m0 12v3"/></svg>
        </button>
      </div>

      {/* Edge delete popup */}
      {edgePopup && edges && edges[edgePopup.idx] && (
        <div
          className="absolute z-30 flex items-center gap-2 bg-[#1a1a25] border border-border/70 rounded-lg px-3 py-2 shadow-lg"
          style={{ left: edgePopup.x + 8, top: edgePopup.y - 16 }}
        >
          <span className="text-[12px] text-text-secondary font-mono whitespace-nowrap">
            {edges[edgePopup.idx].fromEns.replace('.eth', '')} → {edges[edgePopup.idx].toEns.replace('.eth', '')}
          </span>
          <button
            onClick={() => {
              handleRemoveEdge(edges[edgePopup.idx]._id);
              setEdgePopup(null);
              selEdgeRef.current = null;
            }}
            className="h-6 px-2 bg-red-500/20 text-red-400 text-[11px] font-semibold rounded hover:bg-red-500/30 transition-colors cursor-pointer"
          >
            Remove
          </button>
          <button
            onClick={() => { setEdgePopup(null); selEdgeRef.current = null; }}
            className="text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      )}

      {/* Search + Panel toggle — top right */}
      {!panelOpen && (
        <div className="absolute top-4 right-6 z-10 flex gap-2">
          <form onSubmit={(e) => {
            e.preventDefault();
            const q = searchQuery.toLowerCase().trim();
            if (!q) return;
            const matches = nodesRef.current
              .filter((n) => n.id.replace('.eth', '').includes(q) || n.id.includes(q))
              .slice(0, 6);
            const hasExact = matches.some((n) => n.id === norm(q));
            const totalItems = matches.length + (hasExact ? 0 : 1);
            if (searchIdx >= 0 && searchIdx < matches.length) {
              // Select highlighted match
              zoomToNode(matches[searchIdx].id);
              setSearchQuery(matches[searchIdx].id.replace('.eth', ''));
              setSearchFocused(false);
              setSearchIdx(-1);
            } else if (searchIdx === matches.length && !hasExact) {
              // Select "+ Add" option
              handleSearchAddNode();
              setSearchIdx(-1);
            } else {
              handleSearch(e);
            }
          }} className="flex flex-col items-end gap-1 relative">
            <div className="flex items-center gap-1">
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setSearchNotFound(false); setSearchError(''); setSearchIdx(-1); }}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
                  onKeyDown={(e) => {
                    if (!searchFocused || !searchQuery.trim()) return;
                    const q = searchQuery.toLowerCase().trim();
                    const matches = nodesRef.current
                      .filter((n) => n.id.replace('.eth', '').includes(q) || n.id.includes(q))
                      .slice(0, 6);
                    const hasExact = matches.some((n) => n.id === norm(q));
                    const totalItems = matches.length + (hasExact ? 0 : 1);
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setSearchIdx((prev) => (prev + 1) % totalItems);
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setSearchIdx((prev) => (prev <= 0 ? totalItems - 1 : prev - 1));
                    } else if (e.key === 'Escape') {
                      setSearchFocused(false);
                      setSearchIdx(-1);
                    }
                  }}
                  placeholder="Search graph..."
                  className={`h-9 w-48 pl-8 pr-3 bg-[#131316]/80 backdrop-blur-sm border rounded-lg text-[13px] text-text-primary outline-none focus:border-text-secondary transition-colors placeholder:text-text-secondary/50 ${searchNotFound ? 'border-error/50' : 'border-border/50'}`}
                />
                <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-secondary/60"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                {/* Autocomplete dropdown */}
                {searchFocused && searchQuery.trim().length > 0 && (() => {
                  const q = searchQuery.toLowerCase().trim();
                  const matches = nodesRef.current
                    .filter((n) => n.id.replace('.eth', '').includes(q) || n.id.includes(q))
                    .slice(0, 6);
                  const hasExact = matches.some((n) => n.id === norm(q));
                  return (
                    <div className="absolute top-full left-0 mt-1 w-full bg-[#1a1a25] border border-border/70 rounded-lg overflow-hidden shadow-lg z-50">
                      {matches.map((n, i) => (
                        <button
                          key={n.id}
                          type="button"
                          onMouseDown={(e) => { e.preventDefault(); setSearchQuery(n.id.replace('.eth', '')); zoomToNode(n.id); setSearchFocused(false); setSearchIdx(-1); }}
                          className={`w-full px-3 py-2 text-left text-[12px] font-mono text-text-primary transition-colors cursor-pointer ${searchIdx === i ? 'bg-bg-card' : 'hover:bg-bg-card'}`}
                        >
                          {n.id.replace('.eth', '')}
                        </button>
                      ))}
                      {!hasExact && (
                        <button
                          type="button"
                          onMouseDown={(e) => { e.preventDefault(); handleSearchAddNode(); setSearchIdx(-1); }}
                          disabled={nodeLoading}
                          className={`w-full px-3 py-2 text-left text-[12px] text-text-secondary transition-colors cursor-pointer border-t border-border/50 disabled:opacity-40 ${searchIdx === matches.length ? 'bg-bg-card' : 'hover:bg-bg-card'}`}
                        >
                          {nodeLoading ? 'Checking ENS...' : `+ Add "${q}" to graph`}
                        </button>
                      )}
                      {matches.length === 0 && !hasExact && (
                        <div className="px-3 py-1.5 text-[11px] text-text-secondary/60">No matches in graph</div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
            {searchError && (
              <span className="text-error text-[11px] mr-1">{searchError}</span>
            )}
          </form>
          <button
            onClick={() => { setPanelOpen(true); setActiveTab('manage'); }}
            className="flex items-center gap-2 h-9 px-4 bg-[#131316]/80 backdrop-blur-sm border border-border/50 rounded-lg text-sm text-text-primary hover:border-text-secondary transition-colors cursor-pointer"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Manage
          </button>
        </div>
      )}

      {/* ── Side Panel ── */}
      <div className={`absolute top-0 right-0 h-full w-[320px] z-20 transition-transform duration-300 ease-out ${panelOpen ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="h-full bg-[#131316]/95 backdrop-blur-xl border-l border-border/50 flex flex-col overflow-hidden">

          {/* Panel header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-border/50 shrink-0">
            <div className="flex gap-0.5">
              <button
                onClick={() => setActiveTab('profile')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  activeTab === 'profile' ? 'bg-bg-card text-text-primary' : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                Profile
              </button>
              <button
                onClick={() => setActiveTab('manage')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  activeTab === 'manage' ? 'bg-bg-card text-text-primary' : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                Manage
              </button>
            </div>
            <button
              onClick={() => { setPanelOpen(false); selNodeRef.current = null; setSelectedProfile(null); }}
              className="w-7 h-7 flex items-center justify-center text-text-secondary hover:text-text-primary transition-colors cursor-pointer rounded-md hover:bg-bg-card"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          {/* Panel body */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden dark-scrollbar">

            {/* ── Profile Tab ── */}
            {activeTab === 'profile' && (
              <div className="p-4">
                {profileLoading && (
                  <div>
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-12 h-12 rounded-full skeleton-shimmer shrink-0" />
                      <div className="flex-1">
                        <div className="h-4 w-28 skeleton-shimmer rounded mb-2" />
                        <div className="h-3 w-20 skeleton-shimmer rounded" />
                      </div>
                    </div>
                    <div className="h-3 w-full skeleton-shimmer rounded mb-2" />
                    <div className="h-3 w-3/4 skeleton-shimmer rounded" />
                  </div>
                )}

                {!profileLoading && !selectedProfile && (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <div className="w-10 h-10 rounded-full bg-bg-card flex items-center justify-center mb-3">
                      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-text-secondary"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                    </div>
                    <p className="text-text-secondary text-sm">Click a node to view its profile</p>
                  </div>
                )}

                {!profileLoading && selectedProfile && (
                  <>
                    {/* Avatar + Name */}
                    <div className="flex items-center gap-3 mb-4">
                      {selectedProfile.avatar ? (
                        <div className="w-12 h-12 rounded-full shrink-0 overflow-hidden bg-bg-card-hover">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={selectedProfile.avatar} alt="" className="w-full h-full object-cover" />
                        </div>
                      ) : (
                        <div
                          className="w-12 h-12 rounded-full flex items-center justify-center text-base font-bold text-white shrink-0"
                          style={{
                            background: (() => {
                              const hue = selectedProfile.name.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
                              return `linear-gradient(135deg, hsl(${hue}, 60%, 45%), hsl(${(hue + 60) % 360}, 70%, 55%))`;
                            })(),
                          }}
                        >
                          {selectedProfile.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="font-display text-base font-bold italic tracking-tight truncate">{selectedProfile.name.replace('.eth', '')}</h3>
                        {selectedProfile.displayName && (
                          <p className="text-text-secondary text-[13px] truncate">{selectedProfile.displayName}</p>
                        )}
                      </div>
                    </div>

                    {/* Bio */}
                    {selectedProfile.bio && (
                      <p className="text-text-secondary text-[13px] leading-relaxed mb-4">{selectedProfile.bio}</p>
                    )}

                    {/* Social tags */}
                    {(selectedProfile.twitter || selectedProfile.github || selectedProfile.email || selectedProfile.website) && (
                      <div className="flex flex-wrap gap-1.5 mb-4">
                        {selectedProfile.twitter && (
                          <a href={`https://twitter.com/${selectedProfile.twitter}`} target="_blank" rel="noopener noreferrer" className="text-[11px] text-text-secondary border border-border/70 rounded px-2 py-0.5 hover:border-text-secondary hover:text-text-primary transition-colors">@{selectedProfile.twitter}</a>
                        )}
                        {selectedProfile.github && (
                          <a href={`https://github.com/${selectedProfile.github}`} target="_blank" rel="noopener noreferrer" className="text-[11px] text-text-secondary border border-border/70 rounded px-2 py-0.5 hover:border-text-secondary hover:text-text-primary transition-colors">gh/{selectedProfile.github}</a>
                        )}
                        {selectedProfile.website && (
                          <a href={selectedProfile.website.startsWith('http') ? selectedProfile.website : `https://${selectedProfile.website}`} target="_blank" rel="noopener noreferrer" className="text-[11px] text-text-secondary border border-border/70 rounded px-2 py-0.5 hover:border-text-secondary hover:text-text-primary transition-colors">{selectedProfile.website.replace(/^https?:\/\//, '')}</a>
                        )}
                        {selectedProfile.email && (
                          <a href={`mailto:${selectedProfile.email}`} className="text-[11px] text-text-secondary border border-border/70 rounded px-2 py-0.5 hover:border-text-secondary hover:text-text-primary transition-colors">{selectedProfile.email}</a>
                        )}
                      </div>
                    )}

                    {/* Wallet */}
                    {selectedProfile.address && (
                      <div className="flex items-center gap-2 mb-4">
                        <span className="text-[12px] font-mono text-text-secondary">{selectedProfile.address.slice(0, 6)}...{selectedProfile.address.slice(-4)}</span>
                        <a
                          href={`https://etherscan.io/address/${selectedProfile.address}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-text-secondary hover:text-text-primary transition-colors"
                        >
                          ↗
                        </a>
                      </div>
                    )}

                    {/* CTA */}
                    <button
                      onClick={() => router.push(`/${selectedProfile.name}`)}
                      className="w-full h-9 bg-text-primary text-bg-primary text-[13px] font-semibold rounded-lg hover:bg-gray-300 transition-colors cursor-pointer"
                    >
                      View Full Profile →
                    </button>

                    {/* Connections */}
                    {(() => {
                      const name = norm(selectedProfile.name);
                      const outgoing = edges.filter((e) => norm(e.fromEns) === name);
                      const incoming = edges.filter((e) => norm(e.toEns) === name);
                      if (outgoing.length === 0 && incoming.length === 0) return null;
                      return (
                        <div className="mt-4">
                          <h4 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-text-secondary mb-2">
                            Connections ({outgoing.length + incoming.length})
                          </h4>
                          <div className="rounded-md border border-border/50 bg-bg-card/50 max-h-[200px] overflow-y-auto dark-scrollbar">
                            {outgoing.map((e) => (
                              <div
                                key={`o-${e._id}`}
                                className="flex items-center justify-between px-3 py-1.5 hover:bg-bg-card text-[11px] transition-colors cursor-pointer group/conn"
                                onClick={() => { zoomToNode(e.toEns); }}
                              >
                                <span className="text-text-secondary truncate font-mono">
                                  <span className="text-text-secondary/40">→ </span>
                                  {e.toEns.replace('.eth', '')}
                                </span>
                                <button
                                  onClick={(ev) => { ev.stopPropagation(); handleRemoveEdge(e._id); }}
                                  className="text-text-secondary hover:text-error transition-colors opacity-0 group-hover/conn:opacity-100 cursor-pointer shrink-0 ml-2"
                                  aria-label="Remove connection"
                                >
                                  <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                                </button>
                              </div>
                            ))}
                            {incoming.map((e) => (
                              <div
                                key={`i-${e._id}`}
                                className="flex items-center justify-between px-3 py-1.5 hover:bg-bg-card text-[11px] transition-colors cursor-pointer group/conn"
                                onClick={() => { zoomToNode(e.fromEns); }}
                              >
                                <span className="text-text-secondary truncate font-mono">
                                  <span className="text-text-secondary/40">← </span>
                                  {e.fromEns.replace('.eth', '')}
                                </span>
                                <button
                                  onClick={(ev) => { ev.stopPropagation(); handleRemoveEdge(e._id); }}
                                  className="text-text-secondary hover:text-error transition-colors opacity-0 group-hover/conn:opacity-100 cursor-pointer shrink-0 ml-2"
                                  aria-label="Remove connection"
                                >
                                  <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </>
                )}
              </div>
            )}

            {/* ── Manage Tab ── */}
            {activeTab === 'manage' && (
              <div className="p-4">
                {/* Add Node */}
                <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-text-secondary mb-2">
                  Add Node
                </h3>
                <form onSubmit={handleAddNode} className="flex gap-2 mb-5 min-w-0">
                  <input
                    type="text"
                    value={newNode}
                    onChange={(e) => setNewNode(e.target.value)}
                    placeholder="name.eth"
                    className="flex-1 min-w-0 h-8 px-2.5 bg-bg-card border border-border/70 rounded-md text-[13px] text-text-primary outline-none focus:border-text-secondary transition-colors placeholder:text-text-secondary/60"
                  />
                  <button
                    type="submit"
                    disabled={nodeLoading || !newNode.trim()}
                    className="h-8 px-3.5 bg-text-primary text-bg-primary text-[13px] font-semibold rounded-md hover:bg-gray-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
                  >
                    Add
                  </button>
                </form>
                {nodeError && <p className="text-error text-xs -mt-3 mb-3">{nodeError}</p>}

                {/* Add Edge */}
                <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-text-secondary mb-2">
                  Add Connection
                </h3>
                <form onSubmit={handleAddEdge} className="mb-5">
                  <div className="flex items-center gap-1.5 mb-2 min-w-0">
                    <input
                      type="text"
                      value={addFrom}
                      onChange={(e) => setAddFrom(e.target.value)}
                      placeholder="from"
                      className="flex-1 min-w-0 h-8 px-2.5 bg-bg-card border border-border/70 rounded-md text-[13px] text-text-primary outline-none focus:border-text-secondary transition-colors placeholder:text-text-secondary/60"
                    />
                    <span className="text-text-secondary/50 text-xs shrink-0">→</span>
                    <input
                      type="text"
                      value={addTo}
                      onChange={(e) => setAddTo(e.target.value)}
                      placeholder="to"
                      className="flex-1 min-w-0 h-8 px-2.5 bg-bg-card border border-border/70 rounded-md text-[13px] text-text-primary outline-none focus:border-text-secondary transition-colors placeholder:text-text-secondary/60"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={addLoading || !addFrom.trim() || !addTo.trim()}
                    className="w-full h-8 bg-text-primary text-bg-primary text-[13px] font-semibold rounded-md hover:bg-gray-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {addLoading ? 'Adding...' : 'Connect'}
                  </button>
                  {addError && <p className="text-error text-xs mt-1">{addError}</p>}
                </form>

                {/* Nodes & Connections list */}
                <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-text-secondary mb-2">
                  Nodes
                </h3>
                <div className="max-h-[300px] overflow-y-auto dark-scrollbar rounded-md border border-border/50 bg-bg-card/50">
                  {(() => {
                    const nodeMap = new Map<string, { fromEdges: typeof edges; toEdges: typeof edges }>();
                    edges.forEach((e) => {
                      const from = norm(e.fromEns);
                      const to = norm(e.toEns);
                      if (!nodeMap.has(from)) nodeMap.set(from, { fromEdges: [], toEdges: [] });
                      if (!nodeMap.has(to)) nodeMap.set(to, { fromEdges: [], toEdges: [] });
                      nodeMap.get(from)!.fromEdges.push(e);
                      nodeMap.get(to)!.toEdges.push(e);
                    });
                    standaloneNodes?.forEach((n) => {
                      const name = norm(n.ensName);
                      if (!nodeMap.has(name)) nodeMap.set(name, { fromEdges: [], toEdges: [] });
                    });
                    const sortedNodes = Array.from(nodeMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));

                    if (sortedNodes.length === 0) {
                      return <p className="text-text-secondary/60 text-xs text-center py-4">No nodes yet</p>;
                    }

                    return sortedNodes.map(([nodeName, { fromEdges: fe, toEdges: te }]) => {
                      const isExpanded = expandedNodes.has(nodeName);
                      const connectionCount = fe.length + te.length;
                      const toggleExpand = () => {
                        setExpandedNodes((prev) => {
                          const next = new Set(prev);
                          if (next.has(nodeName)) next.delete(nodeName);
                          else next.add(nodeName);
                          return next;
                        });
                      };

                      return (
                        <div key={nodeName}>
                          <div className="flex items-center justify-between px-3 py-2 hover:bg-bg-card group text-[12px] transition-colors">
                            <button
                              onClick={toggleExpand}
                              className="flex items-center gap-1.5 cursor-pointer min-w-0 flex-1"
                            >
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="10"
                                height="10"
                                viewBox="0 0 24 24"
                                fill="currentColor"
                                className={`text-text-secondary/50 shrink-0 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                              >
                                <path d="M8 5l8 7-8 7z" />
                              </svg>
                              <span
                                className="text-text-primary font-mono truncate"
                                onClick={(e) => { e.stopPropagation(); zoomToNode(nodeName); }}
                              >
                                {nodeName.replace('.eth', '')}
                              </span>
                              {connectionCount > 0 && (
                                <span className="text-text-secondary/40 text-[10px] shrink-0">{connectionCount}</span>
                              )}
                            </button>
                            <button
                              onClick={() => removeNodeWithEdgesMut({ ensName: nodeName })}
                              className="text-text-secondary hover:text-error transition-colors opacity-0 group-hover:opacity-100 cursor-pointer shrink-0 ml-2"
                              aria-label="Remove node and connections"
                              title="Remove node and all connections"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                            </button>
                          </div>
                          {isExpanded && (fe.length > 0 || te.length > 0) && (
                            <div className="border-t border-border/30">
                              {fe.map((edge) => (
                                <div
                                  key={`f-${edge._id}`}
                                  className="flex items-center justify-between pl-8 pr-3 py-1.5 hover:bg-bg-card group/conn text-[11px] transition-colors cursor-pointer"
                                  onClick={() => zoomToEdge(edge.fromEns, edge.toEns)}
                                >
                                  <span className="text-text-secondary truncate font-mono">
                                    <span className="text-text-secondary/40">→ </span>
                                    {edge.toEns.replace('.eth', '')}
                                  </span>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); handleRemoveEdge(edge._id); }}
                                    className="text-text-secondary hover:text-error transition-colors opacity-0 group-hover/conn:opacity-100 cursor-pointer shrink-0 ml-2"
                                    aria-label="Remove connection"
                                  >
                                    <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                                  </button>
                                </div>
                              ))}
                              {te.map((edge) => (
                                <div
                                  key={`t-${edge._id}`}
                                  className="flex items-center justify-between pl-8 pr-3 py-1.5 hover:bg-bg-card group/conn text-[11px] transition-colors cursor-pointer"
                                  onClick={() => zoomToEdge(edge.fromEns, edge.toEns)}
                                >
                                  <span className="text-text-secondary truncate font-mono">
                                    <span className="text-text-secondary/40">← </span>
                                    {edge.fromEns.replace('.eth', '')}
                                  </span>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); handleRemoveEdge(edge._id); }}
                                    className="text-text-secondary hover:text-error transition-colors opacity-0 group-hover/conn:opacity-100 cursor-pointer shrink-0 ml-2"
                                    aria-label="Remove connection"
                                  >
                                    <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                          {isExpanded && fe.length === 0 && te.length === 0 && (
                            <div className="pl-8 pr-3 py-1.5 text-[11px] text-text-secondary/40 italic">
                              No connections
                            </div>
                          )}
                        </div>
                      );
                    });
                  })()}
                </div>

                {/* Bulk Import */}
                <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-text-secondary mb-2 mt-5">
                  Bulk Import
                </h3>
                <p className="text-[11px] text-text-secondary/60 mb-2">
                  One per line. <code className="text-text-secondary">a,b</code> creates both nodes + connection. Solo name adds a node.
                </p>
                <textarea
                  value={bulkInput}
                  onChange={(e) => setBulkInput(e.target.value)}
                  placeholder={'vitalik,nick\nbalajis\ncdixon,vitalik'}
                  rows={5}
                  className="w-full min-w-0 px-2.5 py-2 bg-bg-card border border-border/70 rounded-md text-[12px] text-text-primary font-mono outline-none focus:border-text-secondary transition-colors placeholder:text-text-secondary/40 resize-none"
                />
                {bulkError && <p className="text-error text-xs mt-1">{bulkError}</p>}
                <button
                  disabled={bulkLoading || !bulkInput.trim()}
                  onClick={async () => {
                    setBulkError('');
                    setBulkLoading(true);
                    setBulkProgress(null);
                    try {
                      const lines = bulkInput.trim().split('\n').map((l) => l.trim()).filter(Boolean);
                      const allNames = new Set<string>();
                      for (const line of lines) {
                        line.split(',').map((p) => p.trim()).filter(Boolean).forEach((n) => allNames.add(norm(n)));
                      }
                      const nameArr = Array.from(allNames);
                      const totalNames = nameArr.length;

                      // Phase 1: Validate names
                      let validated = 0;
                      const validNames = new Set<string>();
                      const invalid: string[] = [];
                      // Validate in batches of 5 for visible progress
                      for (let i = 0; i < nameArr.length; i += 5) {
                        const batch = nameArr.slice(i, i + 5);
                        const results = await Promise.all(
                          batch.map(async (name) => ({ name, exists: await validateEns(name) }))
                        );
                        for (const r of results) {
                          if (r.exists) validNames.add(r.name);
                          else invalid.push(r.name.replace('.eth', ''));
                        }
                        validated += batch.length;
                        setBulkProgress({ phase: 'Validating', current: validated, total: totalNames });
                      }

                      // Phase 2: Import valid entries
                      const validLines = lines.filter((line) => {
                        const parts = line.split(',').map((p) => p.trim()).filter(Boolean);
                        if (parts.length >= 2) return validNames.has(norm(parts[0])) && validNames.has(norm(parts[1]));
                        if (parts.length === 1) return validNames.has(norm(parts[0]));
                        return false;
                      });
                      const totalLines = validLines.length;
                      let imported = 0;

                      for (const line of validLines) {
                        const parts = line.split(',').map((p) => p.trim()).filter(Boolean);
                        if (parts.length >= 2) {
                          await addEdgeMut({ fromEns: parts[0], toEns: parts[1] }).catch(() => {});
                        } else if (parts.length === 1) {
                          await addNodeMut({ ensName: parts[0] }).catch(() => {});
                        }
                        imported++;
                        setBulkProgress({ phase: 'Importing', current: imported, total: totalLines });
                      }

                      setBulkInput('');
                      setBulkProgress(null);
                      if (invalid.length > 0) {
                        setBulkError(`Imported ${imported} entries. Skipped (not on ENS): ${invalid.join(', ')}`);
                      }
                    } catch (err: unknown) {
                      setBulkError(err instanceof Error ? err.message : 'Import failed');
                    } finally {
                      setBulkLoading(false);
                      setBulkProgress(null);
                    }
                  }}
                  className="w-full h-8 mt-2 bg-text-primary text-bg-primary text-[13px] font-semibold rounded-md hover:bg-gray-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {bulkLoading ? 'Importing...' : 'Import All'}
                </button>
                {bulkProgress && (
                  <div className="mt-2">
                    <div className="flex items-center justify-between text-[11px] text-text-secondary mb-1">
                      <span>{bulkProgress.phase}</span>
                      <span>{bulkProgress.current}/{bulkProgress.total}</span>
                    </div>
                    <div className="w-full h-1.5 bg-bg-card rounded-full overflow-hidden">
                      <div
                        className="h-full bg-text-secondary rounded-full transition-all duration-200"
                        style={{ width: `${bulkProgress.total > 0 ? (bulkProgress.current / bulkProgress.total) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
