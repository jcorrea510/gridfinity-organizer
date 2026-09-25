/**
 * Integer rectangle helpers in grid-unit space.
 *
 * Coordinate system: origin at the top-left (back-left) corner of the
 * organizer, X grows to the right, Y grows toward the front. A rect covers the
 * cells [x, x + w) × [y, y + d).
 */
import type { GridSize, Rotation } from '@/types/layout';

export interface Rect {
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface Point {
  x: number;
  y: number;
}

/** True when two rects share at least one cell (touching edges do not overlap). */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d;
}

/** True when `r` lies entirely within the grid. */
export function rectInBounds(r: Rect, grid: GridSize): boolean {
  return r.x >= 0 && r.y >= 0 && r.x + r.w <= grid.cols && r.y + r.d <= grid.rows;
}

/** True when `outer` fully contains `inner`. */
export function rectContains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.d <= outer.y + outer.d
  );
}

/** Bounding box of a set of rects, or null for an empty set. */
export function boundsOf(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.w > maxX) maxX = r.x + r.w;
    if (r.y + r.d > maxY) maxY = r.y + r.d;
  }
  return { x: minX, y: minY, w: maxX - minX, d: maxY - minY };
}

export function translateRect<T extends Rect>(r: T, dx: number, dy: number): T {
  return { ...r, x: r.x + dx, y: r.y + dy };
}

/** Number of cells covered by a rect. */
export function rectArea(r: Rect): number {
  return r.w * r.d;
}

/**
 * Clamp a translation so every rect stays inside the grid. Returns the
 * adjusted delta. Rects larger than the grid are pinned to the origin.
 */
export function clampDeltaToGrid(
  rects: readonly Rect[],
  dx: number,
  dy: number,
  grid: GridSize,
): Point {
  const b = boundsOf(rects);
  if (!b) return { x: 0, y: 0 };
  const minDx = -b.x;
  const maxDx = grid.cols - (b.x + b.w);
  const minDy = -b.y;
  const maxDy = grid.rows - (b.y + b.d);
  return {
    x: maxDx < minDx ? minDx : Math.min(maxDx, Math.max(minDx, dx)),
    y: maxDy < minDy ? minDy : Math.min(maxDy, Math.max(minDy, dy)),
  };
}

/** Clamp a single rect's origin into the grid (size unchanged). */
export function clampRectToGrid<T extends Rect>(r: T, grid: GridSize): T {
  const x = Math.max(0, Math.min(r.x, grid.cols - r.w));
  const y = Math.max(0, Math.min(r.y, grid.rows - r.d));
  return { ...r, x, y };
}

export function normalizeRotation(deg: number): Rotation {
  const n = (((Math.round(deg / 90) * 90) % 360) + 360) % 360;
  return n as Rotation;
}

/**
 * Rotate a rect 90° clockwise around its centre, snapping the result to whole
 * cells. Width and depth swap; the rect stays as close to its original centre
 * as integer positions allow.
 */
export function rotateRectCw<T extends Rect & { rotation: Rotation }>(r: T): T {
  const x = r.x + Math.floor((r.w - r.d) / 2);
  const y = r.y + Math.floor((r.d - r.w) / 2);
  return { ...r, x, y, w: r.d, d: r.w, rotation: normalizeRotation(r.rotation + 90) };
}
