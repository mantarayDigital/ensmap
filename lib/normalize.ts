/**
 * Normalize ENS name: lowercase, trim, append .eth if missing.
 * "balajis" → "balajis.eth", "Vitalik.eth" → "vitalik.eth"
 */
export function normalizeEns(name: string): string {
  const n = name.toLowerCase().trim();
  if (!n) return n;
  return n.endsWith('.eth') ? n : `${n}.eth`;
}
