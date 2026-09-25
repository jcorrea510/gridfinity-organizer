/**
 * Gridfinity dimension calculations.
 *
 * Every conversion between Gridfinity units and millimetres in the app goes
 * through this module. The constants come from `GRIDFINITY_SPEC`; see
 * `src/config/gridfinity.ts` for sources and the conventions assumed.
 *
 * Key formulas
 * ------------
 *   grid span (mm)        = 42 · n                       (baseplate / cell pitch)
 *   bin outer size (mm)   = 42 · n − 0.5                 (0.25 mm clearance per side)
 *   bin height (mm)       = 7 · h                        (includes base, excludes lip)
 *   bin height + lip (mm) = 7 · h + 4.4
 *   baseplate height (mm) = 5 + style extra thickness    (0 when there is no baseplate)
 *   seated top (mm)       = style extra thickness + 7 · h (+ 4.4 lip)
 */
import {
  type BaseplateStyleId,
  GRIDFINITY_SPEC as SPEC,
  getBaseplateStyle,
} from '@/config/gridfinity';
import type { Bin, DrawerDimensions, GridSize } from '@/types/layout';

/** Round to 0.01 mm to hide binary floating-point noise (e.g. 25.400000000000002). */
export function roundMm(mm: number): number {
  return Math.round(mm * 100) / 100;
}

/** Distance covered by `units` grid cells, i.e. the baseplate span (mm). */
export function gridSpanMm(units: number): number {
  return roundMm(units * SPEC.gridPitchMm);
}

/** Convert millimetres to (fractional) grid units. */
export function mmToGridUnits(mm: number): number {
  return mm / SPEC.gridPitchMm;
}

/**
 * Outer dimension of a bin spanning `units` grid cells (mm).
 * 1U → 41.5 mm, 2U → 83.5 mm, 3U → 125.5 mm …
 */
export function binOuterMm(units: number): number {
  if (units <= 0) return 0;
  return roundMm(units * SPEC.gridPitchMm - SPEC.binGapMm);
}

/** Nominal bin height for `heightUnits` (mm), including base, excluding lip. */
export function heightUnitsToMm(heightUnits: number): number {
  return roundMm(heightUnits * SPEC.heightUnitMm);
}

/** Convert a millimetre height to (fractional) height units. */
export function mmToHeightUnits(mm: number): number {
  return mm / SPEC.heightUnitMm;
}

/** Bin height in mm, optionally including the stacking lip. */
export function binHeightMm(heightUnits: number, stackingLip: boolean): number {
  return roundMm(heightUnitsToMm(heightUnits) + (stackingLip ? SPEC.stackingLip.heightMm : 0));
}

export interface BinPhysicalSize {
  /** Outer size along X (mm). */
  widthMm: number;
  /** Outer size along Y (mm). */
  depthMm: number;
  /** Nominal height 7·h (mm), including base, excluding lip. */
  heightMm: number;
  /** Height including the stacking lip when the bin has one (mm). */
  totalHeightMm: number;
}

/** Physical outer dimensions of a bin as placed on the grid. */
export function binPhysicalSize(bin: Pick<Bin, 'w' | 'd' | 'h' | 'stackingLip'>): BinPhysicalSize {
  return {
    widthMm: binOuterMm(bin.w),
    depthMm: binOuterMm(bin.d),
    heightMm: heightUnitsToMm(bin.h),
    totalHeightMm: binHeightMm(bin.h, bin.stackingLip),
  };
}

/**
 * The bin's own (model) width × depth in grid units, independent of how it is
 * rotated on the grid. For a bin rotated 90°/270° the grid extents are swapped
 * relative to the model. Useful for export to generators (STL/3MF) later.
 */
export function binModelSize(bin: Pick<Bin, 'w' | 'd' | 'rotation'>): { w: number; d: number } {
  return bin.rotation === 90 || bin.rotation === 270
    ? { w: bin.d, d: bin.w }
    : { w: bin.w, d: bin.d };
}

/** Position of the bin's outer faces relative to the baseplate origin (mm). */
export function binOffsetMm(bin: Pick<Bin, 'x' | 'y'>): { xMm: number; yMm: number } {
  return {
    xMm: roundMm(bin.x * SPEC.gridPitchMm + SPEC.binClearancePerSideMm),
    yMm: roundMm(bin.y * SPEC.gridPitchMm + SPEC.binClearancePerSideMm),
  };
}

/** Physical footprint of a baseplate / organizer of `grid` size (mm). */
export function baseplateSizeMm(grid: GridSize): { widthMm: number; depthMm: number } {
  return { widthMm: gridSpanMm(grid.cols), depthMm: gridSpanMm(grid.rows) };
}

/** Total height of the baseplate itself (mm); 0 when there is no baseplate. */
export function baseplateHeightMm(style: BaseplateStyleId): number {
  if (style === 'none') return 0;
  return roundMm(SPEC.baseplateMinHeightMm + getBaseplateStyle(style).extraThicknessMm);
}

/**
 * Height of the top of a seated bin above the surface the baseplate rests on
 * (mm). See assumption 6 in `src/config/gridfinity.ts`.
 */
export function seatedBinTopMm(
  bin: Pick<Bin, 'h' | 'stackingLip'>,
  style: BaseplateStyleId,
): number {
  const extra = style === 'none' ? 0 : getBaseplateStyle(style).extraThicknessMm;
  return roundMm(extra + binHeightMm(bin.h, bin.stackingLip));
}

export interface DrawerFit {
  /** Largest grid that fits the drawer interior. */
  maxCols: number;
  maxRows: number;
  /** Whether the current grid fits within the drawer footprint. */
  fits: boolean;
  /** Remaining space around the current grid (negative when it overflows) (mm). */
  spareWidthMm: number;
  spareDepthMm: number;
  /** Remaining headroom above the tallest seated bin, or null when drawer height is unknown (mm). */
  spareHeightMm: number | null;
}

/** Largest number of whole grid units that fit in `mm`. */
export function maxUnitsForMm(mm: number): number {
  if (!Number.isFinite(mm) || mm <= 0) return 0;
  // Small epsilon so e.g. 420 mm yields exactly 10 units despite FP noise.
  return Math.floor(mm / SPEC.gridPitchMm + 1e-9);
}

/** How a grid fits into a drawer. `tallestMm` is the tallest seated bin top. */
export function drawerFit(drawer: DrawerDimensions, grid: GridSize, tallestMm: number): DrawerFit {
  const { widthMm, depthMm } = baseplateSizeMm(grid);
  const spareWidthMm = roundMm(drawer.widthMm - widthMm);
  const spareDepthMm = roundMm(drawer.depthMm - depthMm);
  const spareHeightMm = drawer.heightMm > 0 ? roundMm(drawer.heightMm - tallestMm) : null;
  return {
    maxCols: maxUnitsForMm(drawer.widthMm),
    maxRows: maxUnitsForMm(drawer.depthMm),
    fits: spareWidthMm >= 0 && spareDepthMm >= 0 && (spareHeightMm === null || spareHeightMm >= 0),
    spareWidthMm,
    spareDepthMm,
    spareHeightMm,
  };
}

/** Tallest height (in height units) that fits under `mm`, accounting for baseplate and lip. */
export function maxHeightUnitsForMm(
  mm: number,
  style: BaseplateStyleId,
  stackingLip: boolean,
): number {
  const extra = style === 'none' ? 0 : getBaseplateStyle(style).extraThicknessMm;
  const available = mm - extra - (stackingLip ? SPEC.stackingLip.heightMm : 0);
  if (available <= 0) return 0;
  return Math.floor(available / SPEC.heightUnitMm + 1e-9);
}
