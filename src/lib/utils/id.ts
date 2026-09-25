/** Generate a collision-resistant id. Uses `crypto.randomUUID` when available. */
export function createId(prefix = ''): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return prefix + c.randomUUID();
  // Fallback for non-secure contexts (e.g. served over plain HTTP on a LAN IP).
  const rand = () => Math.random().toString(36).slice(2, 10);
  return `${prefix}${Date.now().toString(36)}-${rand()}-${rand()}`;
}
