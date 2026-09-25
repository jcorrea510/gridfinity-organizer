/**
 * Coordinate conversion between the three spaces used by the canvas:
 *
 *  - grid space:   integer Gridfinity cells (the model)
 *  - world space:  CSS pixels at 100 % zoom; 1 mm = WORLD_PX_PER_MM px
 *  - screen space: CSS pixels relative to the canvas element
 *
 *   world  = mm · WORLD_PX_PER_MM
 *   screen = world · zoom + pan
 *
 * Because world space is derived from millimetres, bins are drawn at their
 * true physical size (41.5 mm per unit with 0.5 mm gaps) — the gaps visible
 * between bins on the canvas are the real clearance.
 */
import { GRIDFINITY_SPEC } from '@/config/gridfinity';
import { binOffsetMm, binOuterMm, gridSpanMm } from '@/lib/gridfinity/dimensions';
import type { Point, Rect } from '@/lib/geometry/rect';
import type { Bin, GridSize } from '@/types/layout';

/** World pixels per millimetre at 100 % zoom (one 42 mm cell = 63 px). */
export const WORLD_PX_PER_MM = 1.5;

/** Size of one grid cell in world pixels. */
export const CELL_PX = GRIDFINITY_SPEC.gridPitchMm * WORLD_PX_PER_MM;

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 5;

export interface Viewport {
  /** Screen-space offset of the world origin. */
  x: number;
  y: number;
  zoom: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface WorldRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function mmToWorld(mm: number): number {
  return mm * WORLD_PX_PER_MM;
}

export function worldToMm(px: number): number {
  return px / WORLD_PX_PER_MM;
}

/** World-space position of a grid line. */
export function gridToWorld(units: number): number {
  return mmToWorld(gridSpanMm(units));
}

/** Grid cell containing a world-space point (may be outside the grid). */
export function worldToCell(p: Point): Point {
  return { x: Math.floor(p.x / CELL_PX), y: Math.floor(p.y / CELL_PX) };
}

/** Round a world-space distance to whole cells (used for drag snapping). */
export function snapWorldDelta(px: number): number {
  const n = Math.round(px / CELL_PX);
  return n === 0 ? 0 : n; // avoid -0
}

/** World-space rectangle of the whole organizer grid. */
export function gridWorldRect(grid: GridSize): WorldRect {
  return { left: 0, top: 0, width: gridToWorld(grid.cols), height: gridToWorld(grid.rows) };
}

/**
 * World-space rectangle of a bin's outer faces: inset by the 0.25 mm
 * clearance on every side, 42·n − 0.5 mm across.
 */
export function binWorldRect(bin: Pick<Bin, 'x' | 'y' | 'w' | 'd'>): WorldRect {
  const { xMm, yMm } = binOffsetMm(bin);
  return {
    left: mmToWorld(xMm),
    top: mmToWorld(yMm),
    width: mmToWorld(binOuterMm(bin.w)),
    height: mmToWorld(binOuterMm(bin.d)),
  };
}

/** World-space rectangle spanned by whole cells (no clearance inset). */
export function cellsWorldRect(r: Rect): WorldRect {
  return {
    left: gridToWorld(r.x),
    top: gridToWorld(r.y),
    width: gridToWorld(r.w),
    height: gridToWorld(r.d),
  };
}

export function worldToScreen(p: Point, vp: Viewport): Point {
  return { x: p.x * vp.zoom + vp.x, y: p.y * vp.zoom + vp.y };
}

export function screenToWorld(p: Point, vp: Viewport): Point {
  return { x: (p.x - vp.x) / vp.zoom, y: (p.y - vp.y) / vp.zoom };
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Zoom by `factor`, keeping the world point under `anchor` (screen) fixed. */
export function zoomAt(vp: Viewport, anchor: Point, factor: number): Viewport {
  const zoom = clampZoom(vp.zoom * factor);
  if (zoom === vp.zoom) return vp;
  const world = screenToWorld(anchor, vp);
  return { zoom, x: anchor.x - world.x * zoom, y: anchor.y - world.y * zoom };
}

/** Set an absolute zoom level around `anchor`. */
export function zoomTo(vp: Viewport, anchor: Point, zoom: number): Viewport {
  return zoomAt(vp, anchor, clampZoom(zoom) / vp.zoom);
}

/**
 * Viewport that fits `rect` (world) inside `size` (screen) with `padding`
 * pixels on every side, never zooming in beyond `maxZoom`.
 */
export function fitRect(rect: WorldRect, size: Size, padding = 48, maxZoom = 2): Viewport {
  const availW = Math.max(1, size.width - padding * 2);
  const availH = Math.max(1, size.height - padding * 2);
  const zoom = clampZoom(
    Math.min(maxZoom, availW / Math.max(1, rect.width), availH / Math.max(1, rect.height)),
  );
  return {
    zoom,
    x: (size.width - rect.width * zoom) / 2 - rect.left * zoom,
    y: (size.height - rect.height * zoom) / 2 - rect.top * zoom,
  };
}

/** Viewport that centres `rect` at the current zoom. */
export function centerRect(rect: WorldRect, size: Size, zoom: number): Viewport {
  return {
    zoom,
    x: (size.width - rect.width * zoom) / 2 - rect.left * zoom,
    y: (size.height - rect.height * zoom) / 2 - rect.top * zoom,
  };
}

/** Pan the viewport the minimum amount needed to bring `rect` fully into view. */
export function scrollIntoView(vp: Viewport, rect: WorldRect, size: Size, margin = 32): Viewport {
  const left = rect.left * vp.zoom + vp.x;
  const top = rect.top * vp.zoom + vp.y;
  const right = left + rect.width * vp.zoom;
  const bottom = top + rect.height * vp.zoom;
  let dx = 0;
  let dy = 0;
  if (right - left > size.width - margin * 2) dx = (size.width - (right - left)) / 2 - left;
  else if (left < margin) dx = margin - left;
  else if (right > size.width - margin) dx = size.width - margin - right;
  if (bottom - top > size.height - margin * 2) dy = (size.height - (bottom - top)) / 2 - top;
  else if (top < margin) dy = margin - top;
  else if (bottom > size.height - margin) dy = size.height - margin - bottom;
  if (dx === 0 && dy === 0) return vp;
  return { ...vp, x: vp.x + dx, y: vp.y + dy };
}

/** Normalised rectangle from two corner points. */
export function rectFromPoints(a: Point, b: Point): WorldRect {
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

export function worldRectsIntersect(a: WorldRect, b: WorldRect): boolean {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  );
}
