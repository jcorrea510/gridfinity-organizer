import { computeLayoutStats, type LayoutStats } from '@/lib/layout/stats';
import { useActiveLayout } from '@/state/layoutStore';
import type { Layout } from '@/types/layout';

// Layouts are immutable, so stats can be cached per layout object and shared
// by every component that needs them (canvas, inspector, status bar…).
const cache = new WeakMap<Layout, LayoutStats>();

export function getLayoutStats(layout: Layout): LayoutStats {
  let stats = cache.get(layout);
  if (!stats) {
    stats = computeLayoutStats(layout);
    cache.set(layout, stats);
  }
  return stats;
}

export function useLayoutStats(): LayoutStats | null {
  const layout = useActiveLayout();
  return layout ? getLayoutStats(layout) : null;
}
