/**
 * Align and distribute operations for multi-selections, in grid units.
 * These only compute new positions; validation happens in the layout operations.
 */
import { boundsOf, type Rect } from '@/lib/geometry/rect';

export type AlignMode = 'left' | 'right' | 'top' | 'bottom' | 'center-x' | 'center-y';
export type DistributeAxis = 'horizontal' | 'vertical';

/** Returns rects (same order) aligned to the selection bounds. */
export function alignRects<T extends Rect>(rects: readonly T[], mode: AlignMode): T[] {
  const b = boundsOf(rects);
  if (!b || rects.length < 2) return rects.slice();
  return rects.map((r) => {
    switch (mode) {
      case 'left':
        return { ...r, x: b.x };
      case 'right':
        return { ...r, x: b.x + b.w - r.w };
      case 'top':
        return { ...r, y: b.y };
      case 'bottom':
        return { ...r, y: b.y + b.d - r.d };
      case 'center-x':
        return { ...r, x: b.x + Math.floor((b.w - r.w) / 2) };
      case 'center-y':
        return { ...r, y: b.y + Math.floor((b.d - r.d) / 2) };
    }
  });
}

/**
 * Distribute rects so the gaps between neighbours along an axis are equal.
 * The first and last rects (by position) stay put. Because positions are whole
 * cells, any remainder is spread one cell at a time over the first gaps.
 * Returns rects in the original order.
 */
export function distributeRects<T extends Rect>(rects: readonly T[], axis: DistributeAxis): T[] {
  if (rects.length < 3) return rects.slice();
  const pos = (r: Rect) => (axis === 'horizontal' ? r.x : r.y);
  const size = (r: Rect) => (axis === 'horizontal' ? r.w : r.d);

  const order = rects
    .map((r, i) => ({ r, i }))
    .sort((a, b) => pos(a.r) - pos(b.r) || size(a.r) - size(b.r) || a.i - b.i);

  const first = order[0]!.r;
  const last = order[order.length - 1]!.r;
  const start = pos(first);
  const end = pos(last) + size(last);
  const totalSize = order.reduce((sum, o) => sum + size(o.r), 0);
  const free = end - start - totalSize;
  const gaps = order.length - 1;
  const baseGap = Math.floor(free / gaps);
  let remainder = free - baseGap * gaps;

  const result = rects.slice();
  let cursor = start;
  order.forEach((o, k) => {
    const placed = axis === 'horizontal' ? { ...o.r, x: cursor } : { ...o.r, y: cursor };
    // Keep the last rect exactly where it was (it already defines the end).
    result[o.i] = k === order.length - 1 ? o.r : placed;
    cursor += size(o.r) + baseGap;
    if (remainder > 0) {
      cursor += 1;
      remainder -= 1;
    }
  });
  return result;
}
