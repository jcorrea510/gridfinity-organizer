/**
 * Parameters of the parametric bin generator.
 *
 * A `BinParams` object fully describes one printable bin. It is plain JSON so
 * it can be saved, exported and shared, and every value is validated by
 * `sanitizeBinParams` before it reaches the geometry code.
 *
 * Physical constants (grid pitch, base profile, stacking lip, magnet size…)
 * come from `GRIDFINITY_SPEC`; only values that differ between generators
 * (wall thickness, divider thickness, label tab size, scoop radius) are
 * parameters here.
 */
import { GRIDFINITY_SPEC, LIMITS } from '@/config/gridfinity';
import { binHeightMm, binOuterMm } from '@/lib/gridfinity/dimensions';
import { clamp } from '@/lib/utils/math';

export type LabelTabStyle = 'none' | 'full' | 'left' | 'center' | 'right';
export type HolePlacement = 'all' | 'corners';
export type MeshQuality = 'draft' | 'normal' | 'fine';

export interface BinParams {
  /** Footprint along X, in grid units (42 mm). */
  gridX: number;
  /** Footprint along Y, in grid units (42 mm). */
  gridY: number;
  /** Height in Gridfinity height units (7 mm), including the base, excluding the lip. */
  heightUnits: number;
  /** Standard stacking lip on top of the walls (+4.4 mm). */
  stackingLip: boolean;
  /** Solid block (spacer) instead of an open bin. */
  solid: boolean;
  /** Number of compartments along X (left to right). */
  compartmentsX: number;
  /** Number of compartments along Y (front to back). */
  compartmentsY: number;
  /** Outer wall thickness (mm). */
  wallMm: number;
  /** Divider wall thickness (mm). */
  dividerMm: number;
  /** How far the dividers stop below the top of the walls (mm). 0 = full height. */
  dividerDropMm: number;
  /** Finger scoop along the front of each compartment, 0 (none) to 1 (largest). */
  scoop: number;
  /** Label shelf along the back of each compartment. */
  labelTab: LabelTabStyle;
  /** Depth of the label shelf, front to back (mm). */
  labelTabDepthMm: number;
  /** Pockets for 6 × 2 mm magnets under each foot. */
  magnetHoles: boolean;
  /** Holes for M3 screws under each foot. */
  screwHoles: boolean;
  /** Which feet get magnet / screw holes. */
  holePlacement: HolePlacement;
  /** Magnet pocket diameter (mm); raise for a looser fit, lower to press-fit. */
  magnetHoleDiameterMm: number;
  /** Magnet pocket depth (mm). */
  magnetHoleDepthMm: number;
  /** Mesh resolution for curves. */
  quality: MeshQuality;
}

export const DESIGN_LIMITS = {
  minGrid: 1,
  maxGrid: LIMITS.maxBinUnits,
  /** 2U is the smallest bin with an interior (1U is the 7 mm base alone). */
  minHeightUnits: 2,
  /** A solid block can be 1U: the 7 mm base alone, like a 1U layout bin. */
  minSolidHeightUnits: 1,
  maxHeightUnits: LIMITS.maxBinHeightUnits,
  maxCompartments: 12,
  minWallMm: 0.8,
  maxWallMm: 3,
  minDividerMm: 0.8,
  maxDividerMm: 4,
  maxDividerDropMm: 60,
  minLabelTabDepthMm: 6,
  maxLabelTabDepthMm: 24,
  minMagnetDiameterMm: 5.6,
  maxMagnetDiameterMm: 8.5,
  minMagnetDepthMm: 1.2,
  maxMagnetDepthMm: 4,
} as const;

export const DEFAULT_BIN_PARAMS: BinParams = {
  gridX: 2,
  gridY: 2,
  heightUnits: 6,
  stackingLip: true,
  solid: false,
  compartmentsX: 1,
  compartmentsY: 1,
  wallMm: 0.95,
  dividerMm: 1.2,
  dividerDropMm: 0,
  scoop: 0.6,
  labelTab: 'full',
  labelTabDepthMm: 12,
  magnetHoles: false,
  screwHoles: false,
  holePlacement: 'all',
  magnetHoleDiameterMm: GRIDFINITY_SPEC.hardware.magnetHoleDiameterMm,
  magnetHoleDepthMm: GRIDFINITY_SPEC.hardware.magnetHoleDepthMm,
  quality: 'normal',
};

export const LABEL_TAB_STYLES: readonly LabelTabStyle[] = [
  'none',
  'full',
  'left',
  'center',
  'right',
];
export const MESH_QUALITIES: readonly MeshQuality[] = ['draft', 'normal', 'fine'];

/** Build plates the designer checks a bin against. Sizes in mm (X × Y × Z). */
export interface PrinterProfile {
  id: string;
  name: string;
  bedX: number;
  bedY: number;
  maxZ: number;
}

export const PRINTERS: readonly PrinterProfile[] = [
  { id: 'a1-mini', name: 'Bambu Lab A1 mini', bedX: 180, bedY: 180, maxZ: 180 },
  { id: 'p-series', name: 'Bambu Lab P1/P2S/X1', bedX: 256, bedY: 256, maxZ: 256 },
  { id: 'a1', name: 'Bambu Lab A1', bedX: 256, bedY: 256, maxZ: 256 },
] as const;

/* -------------------------------------------------------------------------- */

function num(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function int(v: unknown, min: number, max: number, fallback: number): number {
  return clamp(Math.round(num(v, fallback)), min, max);
}

function real(v: unknown, min: number, max: number, fallback: number): number {
  return Math.round(clamp(num(v, fallback), min, max) * 100) / 100;
}

function oneOf<T extends string>(v: unknown, options: readonly T[], fallback: T): T {
  return typeof v === 'string' && (options as readonly string[]).includes(v) ? (v as T) : fallback;
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

/** Repair untrusted parameters (storage, imports) into a valid `BinParams`. Never throws. */
export function sanitizeBinParams(raw: unknown): BinParams {
  const d = DEFAULT_BIN_PARAMS;
  const L = DESIGN_LIMITS;
  const p = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<
    Record<keyof BinParams, unknown>
  >;
  const solid = bool(p.solid, d.solid);
  return {
    gridX: int(p.gridX, L.minGrid, L.maxGrid, d.gridX),
    gridY: int(p.gridY, L.minGrid, L.maxGrid, d.gridY),
    heightUnits: int(
      p.heightUnits,
      solid ? L.minSolidHeightUnits : L.minHeightUnits,
      L.maxHeightUnits,
      d.heightUnits,
    ),
    stackingLip: bool(p.stackingLip, d.stackingLip),
    solid,
    compartmentsX: int(p.compartmentsX, 1, L.maxCompartments, d.compartmentsX),
    compartmentsY: int(p.compartmentsY, 1, L.maxCompartments, d.compartmentsY),
    wallMm: real(p.wallMm, L.minWallMm, L.maxWallMm, d.wallMm),
    dividerMm: real(p.dividerMm, L.minDividerMm, L.maxDividerMm, d.dividerMm),
    dividerDropMm: real(p.dividerDropMm, 0, L.maxDividerDropMm, d.dividerDropMm),
    scoop: real(p.scoop, 0, 1, d.scoop),
    labelTab: oneOf(p.labelTab, LABEL_TAB_STYLES, d.labelTab),
    labelTabDepthMm: real(
      p.labelTabDepthMm,
      L.minLabelTabDepthMm,
      L.maxLabelTabDepthMm,
      d.labelTabDepthMm,
    ),
    magnetHoles: bool(p.magnetHoles, d.magnetHoles),
    screwHoles: bool(p.screwHoles, d.screwHoles),
    holePlacement: oneOf(p.holePlacement, ['all', 'corners'] as const, d.holePlacement),
    magnetHoleDiameterMm: real(
      p.magnetHoleDiameterMm,
      L.minMagnetDiameterMm,
      L.maxMagnetDiameterMm,
      d.magnetHoleDiameterMm,
    ),
    magnetHoleDepthMm: real(
      p.magnetHoleDepthMm,
      L.minMagnetDepthMm,
      L.maxMagnetDepthMm,
      d.magnetHoleDepthMm,
    ),
    quality: oneOf(p.quality, MESH_QUALITIES, d.quality),
  };
}

export function sameBinParams(a: BinParams, b: BinParams): boolean {
  return (Object.keys(DEFAULT_BIN_PARAMS) as (keyof BinParams)[]).every((k) => a[k] === b[k]);
}

/** A stable string key for a parameter set (used to cache and de-duplicate meshes). */
export function binParamsKey(p: BinParams): string {
  return (Object.keys(DEFAULT_BIN_PARAMS) as (keyof BinParams)[])
    .map((k) => `${k}=${String(p[k])}`)
    .join(';');
}

/* -------------------------------------------------------------------------- */
/* Derived information                                                        */
/* -------------------------------------------------------------------------- */

export interface BinEnvelope {
  widthMm: number;
  depthMm: number;
  /** Total height including the stacking lip. */
  heightMm: number;
}

export function binEnvelopeMm(p: BinParams): BinEnvelope {
  return {
    widthMm: binOuterMm(p.gridX),
    depthMm: binOuterMm(p.gridY),
    heightMm: binHeightMm(p.heightUnits, p.stackingLip && !p.solid),
  };
}

export interface PrinterFit {
  printer: PrinterProfile;
  fits: boolean;
  /** Fits only when turned 90° on the plate. */
  rotated: boolean;
}

/** Whether a bin fits on each known build plate (with a 2 mm margin). */
export function printerFits(p: BinParams): PrinterFit[] {
  const env = binEnvelopeMm(p);
  const margin = 2;
  return PRINTERS.map((printer) => {
    const zOk = env.heightMm <= printer.maxZ;
    const straight =
      env.widthMm + margin <= printer.bedX && env.depthMm + margin <= printer.bedY && zOk;
    const turned =
      env.depthMm + margin <= printer.bedX && env.widthMm + margin <= printer.bedY && zOk;
    return { printer, fits: straight || turned, rotated: !straight && turned };
  });
}

/** Short human description, e.g. "2×3 · 6U · lip · 2×1 compartments · magnets". */
export function describeBinParams(p: BinParams): string {
  const parts = [`${p.gridX}×${p.gridY}`, `${p.heightUnits}U`];
  if (p.solid) parts.push('solid');
  else {
    if (p.stackingLip) parts.push('lip');
    if (p.compartmentsX * p.compartmentsY > 1) {
      parts.push(`${p.compartmentsX}×${p.compartmentsY} compartments`);
    }
    if (p.scoop > 0) parts.push('scoop');
    if (p.labelTab !== 'none') parts.push('label');
  }
  if (p.magnetHoles && p.screwHoles) parts.push('magnets + screws');
  else if (p.magnetHoles) parts.push('magnets');
  else if (p.screwHoles) parts.push('screws');
  return parts.join(' · ');
}

/** File-name friendly slug of a label. */
export function slugify(label: string, fallback = 'bin'): string {
  return (
    label
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || fallback
  );
}

/**
 * Print file name for a bin, e.g. `m3-screws-2x3x6u.stl`, or
 * `gridfinity-2x3x6u-lip.stl` when the bin has no name.
 */
export function binFileName(p: BinParams, name: string, extension: 'stl' | '3mf'): string {
  const size = `${p.gridX}x${p.gridY}x${p.heightUnits}u`;
  const trimmed = name.trim();
  const base = trimmed
    ? `${slugify(trimmed)}-${size}`
    : `gridfinity-${size}${p.stackingLip && !p.solid ? '-lip' : ''}`;
  return `${base}.${extension}`;
}
