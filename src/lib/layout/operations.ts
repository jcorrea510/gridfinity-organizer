/**
 * Pure layout editing operations.
 *
 * Every user edit is expressed as a function `(layout, …args) → OpResult`.
 * Operations never mutate their input and never partially apply: either the
 * whole edit is valid (placement in bounds and, unless overlap is enabled,
 * collision-free) or an explanatory error is returned and nothing changes.
 *
 * The state store wraps these with undo/redo history; the UI never edits
 * layouts directly.
 */
import { LIMITS } from '@/config/gridfinity';
import {
  alignRects,
  type AlignMode,
  distributeRects,
  type DistributeAxis,
} from '@/lib/geometry/align';
import {
  checkPlacement,
  findFreeSpot,
  findFreeSpotForGroup,
  OccupancyGrid,
} from '@/lib/geometry/placement';
import {
  boundsOf,
  normalizeRotation,
  type Point,
  rectInBounds,
  rectsOverlap,
  rotateRectCw,
} from '@/lib/geometry/rect';
import { binDisplayName, cloneBins, createBin, normalizeName, nowIso } from '@/lib/layout/factory';
import { clampInt } from '@/lib/utils/math';
import type { Bin, BinGeometry, BinPatch, GridSize, Layout, LayoutSettings } from '@/types/layout';

export type OpResult =
  | { ok: true; layout: Layout; /** Suggested selection after the edit. */ selection?: string[] }
  | { ok: false; error: string };

function ok(layout: Layout, selection?: string[]): OpResult {
  return selection ? { ok: true, layout, selection } : { ok: true, layout };
}

function fail(error: string): OpResult {
  return { ok: false, error };
}

function touch(layout: Layout, patch: Partial<Layout>): Layout {
  return { ...layout, ...patch, updatedAt: nowIso() };
}

/* -------------------------------------------------------------------------- */
/* Validation helpers                                                         */
/* -------------------------------------------------------------------------- */

const OVERLAP_HINT = 'Turn on “Allow overlap” in layout settings to permit this.';

/**
 * Validate `moved` bins (in their new geometry) against the rest of the
 * layout. Returns an error message or null when the placement is valid.
 */
export function validateMovedBins(layout: Layout, moved: readonly Bin[]): string | null {
  const movedIds = new Set(moved.map((b) => b.id));
  const stationary = layout.bins.filter((b) => !movedIds.has(b.id));
  const check = checkPlacement(moved, stationary, layout.grid, layout.settings.allowOverlap);
  if (check.valid) return null;
  if (check.outOfBounds.length > 0) {
    return moved.length === 1
      ? 'That would put the bin outside the grid.'
      : 'That would put some bins outside the grid.';
  }
  const offender = moved[check.collisions[0]!]!;
  const blocker =
    stationary.find((s) => rectsOverlap(s, offender)) ??
    moved.find((m) => m.id !== offender.id && rectsOverlap(m, offender));
  const name = blocker ? `“${binDisplayName(blocker)}”` : 'another bin';
  return `Blocked by ${name}. ${OVERLAP_HINT}`;
}

function sanitizeSize(size: { w: number; d: number; h: number }) {
  return {
    w: clampInt(size.w, LIMITS.minBinUnits, LIMITS.maxBinUnits, 1),
    d: clampInt(size.d, LIMITS.minBinUnits, LIMITS.maxBinUnits, 1),
    h: clampInt(size.h, LIMITS.minBinHeightUnits, LIMITS.maxBinHeightUnits, 3),
  };
}

function replaceBins(layout: Layout, updated: readonly Bin[]): Bin[] {
  const map = new Map(updated.map((b) => [b.id, b]));
  return layout.bins.map((b) => map.get(b.id) ?? b);
}

function selectBins(layout: Layout, ids: readonly string[]): Bin[] {
  const set = new Set(ids);
  return layout.bins.filter((b) => set.has(b.id));
}

function capacityError(layout: Layout, adding: number): string | null {
  if (layout.bins.length + adding > LIMITS.maxBinsPerLayout) {
    return `A layout can hold at most ${LIMITS.maxBinsPerLayout} bins.`;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Bin creation                                                               */
/* -------------------------------------------------------------------------- */

export interface NewBinSpec {
  w: number;
  d: number;
  h: number;
  meta?: Partial<Omit<Bin, 'id' | 'x' | 'y' | 'w' | 'd' | 'h'>>;
}

/**
 * Add a bin at the first free position (reading order), or nearest to
 * `preferred` when given. With overlap enabled and no free space, the bin is
 * placed at `preferred` (or the origin) anyway.
 */
export function addBin(layout: Layout, spec: NewBinSpec, preferred: Point | null = null): OpResult {
  const capErr = capacityError(layout, 1);
  if (capErr) return fail(capErr);
  const size = sanitizeSize(spec);
  if (size.w > layout.grid.cols || size.d > layout.grid.rows) {
    return fail(
      `A ${size.w}×${size.d} bin doesn't fit in a ${layout.grid.cols}×${layout.grid.rows} layout. Enlarge the layout first.`,
    );
  }
  const occupancy = new OccupancyGrid(layout.grid, layout.bins);
  let spot = findFreeSpot(size, occupancy, layout.grid, preferred);
  if (!spot) {
    if (!layout.settings.allowOverlap) {
      return fail(
        `No free space for a ${size.w}×${size.d} bin. Enlarge the layout, free up space or allow overlap.`,
      );
    }
    const p = preferred ?? { x: 0, y: 0 };
    spot = {
      x: Math.max(0, Math.min(p.x, layout.grid.cols - size.w)),
      y: Math.max(0, Math.min(p.y, layout.grid.rows - size.d)),
    };
  }
  const bin = createBin({ ...spec.meta, ...size, x: spot.x, y: spot.y });
  return ok(touch(layout, { bins: [...layout.bins, bin] }), [bin.id]);
}

/**
 * Add a bin exactly at `at` (e.g. dropped from the library). Falls back to
 * the nearest free spot when that position is blocked.
 */
export function addBinAt(layout: Layout, spec: NewBinSpec, at: Point): OpResult {
  const size = sanitizeSize(spec);
  const candidate = createBin({ ...spec.meta, ...size, x: at.x, y: at.y });
  if (!validateMovedBins(layout, [candidate])) {
    const capErr = capacityError(layout, 1);
    if (capErr) return fail(capErr);
    return ok(touch(layout, { bins: [...layout.bins, candidate] }), [candidate.id]);
  }
  return addBin(layout, spec, at);
}

/* -------------------------------------------------------------------------- */
/* Editing                                                                    */
/* -------------------------------------------------------------------------- */

/** Update non-geometric fields (name, contents, tags…) of one or more bins. */
export function updateBinsMeta(layout: Layout, ids: readonly string[], patch: BinPatch): OpResult {
  const set = new Set(ids);
  // Strip geometry so metadata edits can never bypass placement validation.
  const { x: _x, y: _y, w: _w, d: _d, h: _h, rotation: _r, ...meta } = patch;
  const clean: BinPatch = { ...meta };
  if (typeof clean.name === 'string') clean.name = clean.name.slice(0, LIMITS.maxNameLength);
  if (typeof clean.contents === 'string')
    clean.contents = clean.contents.slice(0, LIMITS.maxTextLength);
  if (typeof clean.category === 'string') clean.category = normalizeName(clean.category);
  if (typeof clean.notes === 'string') clean.notes = clean.notes.slice(0, LIMITS.maxTextLength);
  if (clean.tags) clean.tags = normalizeTags(clean.tags);
  let changed = false;
  const bins = layout.bins.map((b) => {
    if (!set.has(b.id)) return b;
    changed = true;
    return { ...b, ...clean };
  });
  if (!changed) return fail('Nothing to update.');
  return ok(touch(layout, { bins }));
}

export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const t = normalizeName(String(raw)).slice(0, LIMITS.maxTagLength);
    const key = t.toLocaleLowerCase();
    if (t && !seen.has(key)) {
      seen.add(key);
      out.push(t);
    }
    if (out.length >= LIMITS.maxTags) break;
  }
  return out;
}

/**
 * Change the geometry (position, footprint, height, rotation) of one bin.
 * Footprint changes grow right/down from the bin's top-left cell; if that
 * would leave the grid, the bin is nudged back inside when possible.
 */
export function setBinGeometry(layout: Layout, id: string, geom: Partial<BinGeometry>): OpResult {
  const bin = layout.bins.find((b) => b.id === id);
  if (!bin) return fail('That bin no longer exists.');
  const size = sanitizeSize({ w: geom.w ?? bin.w, d: geom.d ?? bin.d, h: geom.h ?? bin.h });
  let next: Bin = {
    ...bin,
    ...size,
    x:
      geom.x !== undefined
        ? clampInt(geom.x, -LIMITS.maxLayoutUnits, LIMITS.maxLayoutUnits, bin.x)
        : bin.x,
    y:
      geom.y !== undefined
        ? clampInt(geom.y, -LIMITS.maxLayoutUnits, LIMITS.maxLayoutUnits, bin.y)
        : bin.y,
    rotation: geom.rotation !== undefined ? normalizeRotation(geom.rotation) : bin.rotation,
  };
  if (size.w > layout.grid.cols || size.d > layout.grid.rows) {
    return fail(
      `A ${size.w}×${size.d} bin doesn't fit in this ${layout.grid.cols}×${layout.grid.rows} layout.`,
    );
  }
  // Resizing near an edge: keep the bin in the grid by shifting it back.
  const resized = geom.w !== undefined || geom.d !== undefined;
  if (resized && geom.x === undefined && geom.y === undefined && !rectInBounds(next, layout.grid)) {
    next = {
      ...next,
      x: Math.min(next.x, layout.grid.cols - next.w),
      y: Math.min(next.y, layout.grid.rows - next.d),
    };
  }
  const error = validateMovedBins(layout, [next]);
  if (error) return fail(error);
  return ok(touch(layout, { bins: replaceBins(layout, [next]) }));
}

/** Change height units of several bins (height never affects placement). */
export function setBinsHeight(layout: Layout, ids: readonly string[], h: number): OpResult {
  const height = clampInt(h, LIMITS.minBinHeightUnits, LIMITS.maxBinHeightUnits, 3);
  const set = new Set(ids);
  const bins = layout.bins.map((b) => (set.has(b.id) ? { ...b, h: height } : b));
  return ok(touch(layout, { bins }));
}

/** Translate bins by whole cells. */
export function moveBins(layout: Layout, ids: readonly string[], dx: number, dy: number): OpResult {
  if (dx === 0 && dy === 0) return fail('No movement.');
  const moving = selectBins(layout, ids);
  if (moving.length === 0) return fail('Nothing selected.');
  const moved = moving.map((b) => ({ ...b, x: b.x + dx, y: b.y + dy }));
  const error = validateMovedBins(layout, moved);
  if (error) return fail(error);
  return ok(
    touch(layout, { bins: replaceBins(layout, moved) }),
    moved.map((b) => b.id),
  );
}

export function removeBins(layout: Layout, ids: readonly string[]): OpResult {
  const set = new Set(ids);
  const bins = layout.bins.filter((b) => !set.has(b.id));
  if (bins.length === layout.bins.length) return fail('Nothing to delete.');
  return ok(touch(layout, { bins }), []);
}

export function clearBins(layout: Layout): OpResult {
  if (layout.bins.length === 0) return fail('The layout is already empty.');
  return ok(touch(layout, { bins: [] }), []);
}

/**
 * Insert copies of `source` bins (which may come from another layout),
 * keeping their arrangement, as close as possible to `targetOrigin` (the new
 * top-left of the group) or to their original position.
 */
export function insertBinGroup(
  layout: Layout,
  source: readonly Bin[],
  targetOrigin: Point | null,
  fallbackOffset: Point = { x: 0, y: 0 },
): OpResult {
  if (source.length === 0) return fail('Nothing to paste.');
  const capErr = capacityError(layout, source.length);
  if (capErr) return fail(capErr);
  const b = boundsOf(source)!;
  if (b.w > layout.grid.cols || b.d > layout.grid.rows) {
    return fail(
      `The pasted bins (${b.w}×${b.d}) don't fit in this ${layout.grid.cols}×${layout.grid.rows} layout.`,
    );
  }
  const preferred = targetOrigin
    ? { x: targetOrigin.x - b.x, y: targetOrigin.y - b.y }
    : fallbackOffset;

  let offset: Point | null;
  if (layout.settings.allowOverlap) {
    // Any in-bounds offset is fine; clamp the preferred one into the grid.
    offset = {
      x: Math.max(-b.x, Math.min(preferred.x, layout.grid.cols - (b.x + b.w))),
      y: Math.max(-b.y, Math.min(preferred.y, layout.grid.rows - (b.y + b.d))),
    };
  } else {
    const occupancy = new OccupancyGrid(layout.grid, layout.bins);
    offset = findFreeSpotForGroup(source, occupancy, layout.grid, preferred);
  }
  if (!offset)
    return fail('There is no free space large enough. Enlarge the layout or allow overlap.');
  const copies = cloneBins(source).map((c) => ({ ...c, x: c.x + offset.x, y: c.y + offset.y }));
  return ok(
    touch(layout, { bins: [...layout.bins, ...copies] }),
    copies.map((c) => c.id),
  );
}

/** Duplicate bins next to the originals (to the right when possible). */
export function duplicateBins(layout: Layout, ids: readonly string[]): OpResult {
  const source = selectBins(layout, ids);
  if (source.length === 0) return fail('Nothing selected.');
  const b = boundsOf(source)!;
  const rightFits = b.x + b.w * 2 <= layout.grid.cols;
  const offset = layout.settings.allowOverlap
    ? { x: 1, y: 1 }
    : rightFits
      ? { x: b.w, y: 0 }
      : { x: 0, y: b.d };
  return insertBinGroup(layout, source, null, offset);
}

/** Rotate each bin 90° clockwise around its own centre. */
export function rotateBins(layout: Layout, ids: readonly string[]): OpResult {
  const moving = selectBins(layout, ids);
  if (moving.length === 0) return fail('Nothing selected.');
  const centred = moving.map((b) => rotateRectCw(b));
  if (!validateMovedBins(layout, centred)) {
    return ok(touch(layout, { bins: replaceBins(layout, centred) }), ids.slice());
  }
  // Fall back to rotating around the top-left cell, nudged into the grid.
  const anchored = moving.map((b) => {
    const r = { ...b, w: b.d, d: b.w, rotation: normalizeRotation(b.rotation + 90) };
    return {
      ...r,
      x: Math.max(0, Math.min(r.x, layout.grid.cols - r.w)),
      y: Math.max(0, Math.min(r.y, layout.grid.rows - r.d)),
    };
  });
  const error = validateMovedBins(layout, anchored);
  if (error) return fail(`Can't rotate here. ${error}`);
  return ok(touch(layout, { bins: replaceBins(layout, anchored) }), ids.slice());
}

/**
 * Set a bin's rotation directly. Quarter turns (parity change) swap the
 * footprint around the bin's centre; a half turn only flips the front.
 */
export function setBinRotation(layout: Layout, id: string, rotation: number): OpResult {
  const bin = layout.bins.find((b) => b.id === id);
  if (!bin) return fail('That bin no longer exists.');
  const target = normalizeRotation(rotation);
  if (target === bin.rotation) return fail('Rotation unchanged.');
  const swaps = (target - bin.rotation + 360) % 180 !== 0;
  if (!swaps)
    return ok(touch(layout, { bins: replaceBins(layout, [{ ...bin, rotation: target }]) }));
  const centred = { ...rotateRectCw(bin), rotation: target };
  if (!validateMovedBins(layout, [centred])) {
    return ok(touch(layout, { bins: replaceBins(layout, [centred]) }));
  }
  const anchored = {
    ...bin,
    w: bin.d,
    d: bin.w,
    rotation: target,
    x: Math.max(0, Math.min(bin.x, layout.grid.cols - bin.d)),
    y: Math.max(0, Math.min(bin.y, layout.grid.rows - bin.w)),
  };
  const error = validateMovedBins(layout, [anchored]);
  if (error) return fail(`Can't rotate here. ${error}`);
  return ok(touch(layout, { bins: replaceBins(layout, [anchored]) }));
}

export function alignBins(layout: Layout, ids: readonly string[], mode: AlignMode): OpResult {
  const moving = selectBins(layout, ids);
  if (moving.length < 2) return fail('Select at least two bins to align.');
  const aligned = alignRects(moving, mode);
  if (aligned.every((b, i) => b.x === moving[i]!.x && b.y === moving[i]!.y)) {
    return fail('Already aligned.');
  }
  const error = validateMovedBins(layout, aligned);
  if (error) return fail(`Can't align. ${error}`);
  return ok(touch(layout, { bins: replaceBins(layout, aligned) }), ids.slice());
}

export function distributeBins(
  layout: Layout,
  ids: readonly string[],
  axis: DistributeAxis,
): OpResult {
  const moving = selectBins(layout, ids);
  if (moving.length < 3) return fail('Select at least three bins to distribute.');
  const distributed = distributeRects(moving, axis);
  if (distributed.every((b, i) => b.x === moving[i]!.x && b.y === moving[i]!.y)) {
    return fail('Already evenly distributed.');
  }
  const error = validateMovedBins(layout, distributed);
  if (error) return fail(`Can't distribute. ${error}`);
  return ok(touch(layout, { bins: replaceBins(layout, distributed) }), ids.slice());
}

/* -------------------------------------------------------------------------- */
/* Layout-level edits                                                         */
/* -------------------------------------------------------------------------- */

/** Smallest grid that still contains every bin. */
export function minimumGridFor(layout: Pick<Layout, 'bins'>): GridSize {
  let cols: number = LIMITS.minLayoutUnits;
  let rows: number = LIMITS.minLayoutUnits;
  for (const b of layout.bins) {
    cols = Math.max(cols, b.x + b.w);
    rows = Math.max(rows, b.y + b.d);
  }
  return { cols, rows };
}

export function setGridSize(layout: Layout, grid: GridSize): OpResult {
  const cols = clampInt(grid.cols, LIMITS.minLayoutUnits, LIMITS.maxLayoutUnits, layout.grid.cols);
  const rows = clampInt(grid.rows, LIMITS.minLayoutUnits, LIMITS.maxLayoutUnits, layout.grid.rows);
  if (cols === layout.grid.cols && rows === layout.grid.rows) return fail('Size unchanged.');
  const min = minimumGridFor(layout);
  if (cols < min.cols || rows < min.rows) {
    return fail(
      `Bins extend to ${min.cols}×${min.rows}. Move or remove them before shrinking the layout below that.`,
    );
  }
  return ok(touch(layout, { grid: { cols, rows } }));
}

/** Shrink the grid to the bins' bounding extent (never below 1×1). */
export function trimGridToBins(layout: Layout): OpResult {
  if (layout.bins.length === 0) return fail('Add bins before trimming the layout.');
  return setGridSize(layout, minimumGridFor(layout));
}

export function updateSettings(layout: Layout, patch: Partial<LayoutSettings>): OpResult {
  return ok(touch(layout, { settings: { ...layout.settings, ...patch } }));
}

export function renameLayout(layout: Layout, name: string): OpResult {
  const clean = normalizeName(name);
  if (!clean) return fail('Layout name cannot be empty.');
  if (clean === layout.name) return fail('Name unchanged.');
  return ok(touch(layout, { name: clean }));
}

export function setDescription(layout: Layout, description: string): OpResult {
  return ok(touch(layout, { description: description.slice(0, LIMITS.maxTextLength) }));
}
