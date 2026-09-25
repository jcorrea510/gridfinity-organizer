/**
 * Placement validation and free-space search.
 *
 * Collision checks use an occupancy grid (a count per cell) rather than
 * pairwise rect tests, so validating a move or finding a free spot stays fast
 * with hundreds or thousands of bins: cost is proportional to the number of
 * cells touched, not to the number of bins.
 */
import type { GridSize } from '@/types/layout';
import { boundsOf, type Point, type Rect, rectInBounds } from '@/lib/geometry/rect';

/** Per-cell occupancy counts for a grid. Cells outside the grid are ignored. */
export class OccupancyGrid {
  readonly cols: number;
  readonly rows: number;
  private readonly counts: Uint16Array;

  constructor(grid: GridSize, rects: Iterable<Rect> = []) {
    this.cols = Math.max(0, Math.floor(grid.cols));
    this.rows = Math.max(0, Math.floor(grid.rows));
    this.counts = new Uint16Array(this.cols * this.rows);
    for (const r of rects) this.add(r);
  }

  private forEachCell(r: Rect, fn: (index: number) => void): void {
    const x0 = Math.max(0, r.x);
    const y0 = Math.max(0, r.y);
    const x1 = Math.min(this.cols, r.x + r.w);
    const y1 = Math.min(this.rows, r.y + r.d);
    for (let y = y0; y < y1; y++) {
      const row = y * this.cols;
      for (let x = x0; x < x1; x++) fn(row + x);
    }
  }

  add(r: Rect): void {
    this.forEachCell(r, (i) => {
      this.counts[i] = (this.counts[i] ?? 0) + 1;
    });
  }

  remove(r: Rect): void {
    this.forEachCell(r, (i) => {
      const c = this.counts[i] ?? 0;
      if (c > 0) this.counts[i] = c - 1;
    });
  }

  countAt(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return 0;
    return this.counts[y * this.cols + x] ?? 0;
  }

  /** True when every in-grid cell under `r` is empty. Does not check bounds. */
  isFree(r: Rect): boolean {
    const x0 = Math.max(0, r.x);
    const y0 = Math.max(0, r.y);
    const x1 = Math.min(this.cols, r.x + r.w);
    const y1 = Math.min(this.rows, r.y + r.d);
    for (let y = y0; y < y1; y++) {
      const row = y * this.cols;
      for (let x = x0; x < x1; x++) {
        if ((this.counts[row + x] ?? 0) > 0) return false;
      }
    }
    return true;
  }

  /** Highest occupancy count under `r` (1 = exactly one bin, >1 = overlap). */
  maxCountUnder(r: Rect): number {
    let max = 0;
    this.forEachCell(r, (i) => {
      const c = this.counts[i] ?? 0;
      if (c > max) max = c;
    });
    return max;
  }

  /** Number of cells with at least one occupant. */
  occupiedCellCount(): number {
    let n = 0;
    for (const c of this.counts) if (c > 0) n++;
    return n;
  }
}

export interface PlacementCheck {
  valid: boolean;
  /** Indexes (into the checked rects) that fall outside the grid. */
  outOfBounds: number[];
  /** Indexes (into the checked rects) that collide with another bin. */
  collisions: number[];
}

/**
 * Validate a set of rects being placed together (e.g. a multi-selection being
 * moved) against the remaining, stationary rects.
 *
 * @param moving     rects in their proposed positions
 * @param stationary every other rect on the layout
 * @param allowOverlap skip collision checks when overlap is enabled
 */
export function checkPlacement(
  moving: readonly Rect[],
  stationary: readonly Rect[] | OccupancyGrid,
  grid: GridSize,
  allowOverlap: boolean,
): PlacementCheck {
  const outOfBounds: number[] = [];
  const collisions: number[] = [];
  const occupancy =
    stationary instanceof OccupancyGrid ? stationary : new OccupancyGrid(grid, stationary);

  moving.forEach((r, i) => {
    if (!rectInBounds(r, grid)) outOfBounds.push(i);
  });

  if (!allowOverlap) {
    // Moving rects must not collide with stationary ones…
    moving.forEach((r, i) => {
      if (!occupancy.isFree(r)) collisions.push(i);
    });
    // …or with each other (possible after align/distribute/rotate).
    if (moving.length > 1) {
      const self = new OccupancyGrid(grid);
      moving.forEach((r, i) => {
        if (!self.isFree(r) && !collisions.includes(i)) collisions.push(i);
        self.add(r);
      });
    }
  }

  return { valid: outOfBounds.length === 0 && collisions.length === 0, outOfBounds, collisions };
}

/**
 * Find ids of rects that currently conflict: outside the grid, or (when
 * overlap is not allowed) sharing a cell with another rect.
 */
export function findConflicts<T extends Rect & { id: string }>(
  rects: readonly T[],
  grid: GridSize,
  allowOverlap: boolean,
): Set<string> {
  const conflicts = new Set<string>();
  const occupancy = new OccupancyGrid(grid, rects);
  for (const r of rects) {
    if (!rectInBounds(r, grid)) conflicts.add(r.id);
    else if (!allowOverlap && occupancy.maxCountUnder(r) > 1) conflicts.add(r.id);
  }
  return conflicts;
}

/**
 * Candidate origins ordered by distance from `preferred` (ties broken in
 * reading order), restricted to origins that keep a `w × d` rect in bounds.
 */
function candidateOrigins(grid: GridSize, w: number, d: number, preferred: Point | null): Point[] {
  const maxX = grid.cols - w;
  const maxY = grid.rows - d;
  if (maxX < 0 || maxY < 0) return [];
  const out: Point[] = [];
  for (let y = 0; y <= maxY; y++) for (let x = 0; x <= maxX; x++) out.push({ x, y });
  if (preferred) {
    const dist = (p: Point) => (p.x - preferred.x) ** 2 + (p.y - preferred.y) ** 2;
    out.sort((a, b) => dist(a) - dist(b) || a.y - b.y || a.x - b.x);
  }
  return out;
}

/**
 * Find a free origin for a `w × d` rect. Without `preferred`, searches in
 * reading order (top-left first) — the natural way to fill an organizer.
 * With `preferred`, returns the free origin closest to it.
 */
export function findFreeSpot(
  size: { w: number; d: number },
  occupancy: OccupancyGrid,
  grid: GridSize,
  preferred: Point | null = null,
): Point | null {
  for (const p of candidateOrigins(grid, size.w, size.d, preferred)) {
    if (occupancy.isFree({ x: p.x, y: p.y, w: size.w, d: size.d })) return p;
  }
  return null;
}

/**
 * Find a translation that places a whole group of rects on free cells, as
 * close as possible to `preferredOffset` (default: no movement). Relative
 * positions within the group are preserved. Returns null when no spot exists.
 */
export function findFreeSpotForGroup(
  rects: readonly Rect[],
  occupancy: OccupancyGrid,
  grid: GridSize,
  preferredOffset: Point = { x: 0, y: 0 },
): Point | null {
  const b = boundsOf(rects);
  if (!b) return null;
  const preferredOrigin = { x: b.x + preferredOffset.x, y: b.y + preferredOffset.y };
  for (const origin of candidateOrigins(grid, b.w, b.d, preferredOrigin)) {
    const dx = origin.x - b.x;
    const dy = origin.y - b.y;
    let ok = true;
    for (const r of rects) {
      if (!occupancy.isFree({ x: r.x + dx, y: r.y + dy, w: r.w, d: r.d })) {
        ok = false;
        break;
      }
    }
    if (ok) return { x: dx, y: dy };
  }
  return null;
}
