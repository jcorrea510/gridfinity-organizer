/**
 * Gridfinity specification — the single source of truth for every physical
 * dimension used by the application.
 *
 * Nothing in the UI hardcodes a millimetre value: components and calculations
 * read from `GRIDFINITY_SPEC` (via the helpers in `src/lib/gridfinity`).
 *
 * Sources
 * -------
 * Gridfinity was created by Zack Freedman (2022). The dimensions below come from
 * the community specification and its most widely used reference implementation:
 *
 *  - Gridfinity specification (community maintained): https://gridfinity.xyz/specification/
 *  - Gridfinity Rebuilt OpenSCAD — `src/core/standard.scad` and
 *    `src/core/gridfinity-baseplate.scad`, whose constants are annotated
 *    "Based on https://gridfinity.xyz/specification/":
 *    https://github.com/kennetek/gridfinity-rebuilt-openscad
 *  - Gridfinity unofficial specification (42×42×7 mm grid, 41.5 mm blocks,
 *    6×2 mm magnets): https://github.com/gridfinity-unofficial/specification
 *
 * Conventions & assumptions (also surfaced in the UI "About measurements" panel)
 * ---------------------------------------------------------------------------
 *  1. XY pitch: one grid unit (1U) is 42 mm centre-to-centre in X and Y.
 *  2. Bin footprint: a bin spanning N units measures (42·N − 0.5) mm. The 0.5 mm
 *     gap (0.25 mm per side) is constant regardless of size, so a 1U bin is
 *     41.5 mm and a 2U bin is 83.5 mm — NOT 2 × 41.5 mm.
 *  3. Height unit: 7 mm. A bin that is "hU" tall measures 7·h mm from the
 *     underside of its base to the top of its walls, INCLUDING the 7 mm base and
 *     EXCLUDING the optional stacking lip (Gridfinity Rebuilt `height()` /
 *     `bin_render()` convention).
 *  4. Stacking lip: adds 4.4 mm (0.7 + 1.8 + 1.9 mm profile) on top of the
 *     nominal height when present.
 *  5. Baseplates: each cell is exactly 42 × 42 mm, so a W × D baseplate measures
 *     42·W × 42·D mm with no extra margin. The minimum (thin / "lite") baseplate is
 *     5 mm tall (4.65 mm socket profile + 0.35 mm clearance). Thicker styles add
 *     material underneath the socket (see `BASEPLATE_STYLES`).
 *  6. Seating: the 45° chamfers of the bin base (0.8 / 1.8 / 2.15 mm) and the
 *     baseplate socket (0.7 / 1.8 / 2.15 mm) mate so that the underside of a
 *     seated bin is level with the bottom of the socket. The top of a seated bin
 *     is therefore `baseplate extra thickness + 7·h (+ 4.4 lip)` above the surface
 *     the baseplate rests on.
 *
 * Values that vary between generators (wall thickness, label tab geometry,
 * divider thickness…) are intentionally NOT used for any displayed measurement.
 */

export const GRIDFINITY_SPEC = {
  /** Grid pitch in X and Y (mm). The fundamental Gridfinity unit. */
  gridPitchMm: 42,

  /** Vertical height unit (mm). */
  heightUnitMm: 7,

  /**
   * Total gap between the outer faces of neighbouring bins (mm).
   * Equivalent to 0.25 mm clearance on each side of a bin inside its socket.
   */
  binGapMm: 0.5,

  /** Clearance on each side of a bin inside its baseplate socket (mm). */
  binClearancePerSideMm: 0.25,

  /** Outer corner radius of a bin (mm) — 7.5 mm diameter. */
  binCornerRadiusMm: 3.75,

  /** Bin base ("foot") profile, bottom to top (mm). */
  baseProfile: {
    bottomChamferMm: 0.8,
    verticalMm: 1.8,
    topChamferMm: 2.15,
    /** Height of the profile: 0.8 + 1.8 + 2.15. */
    heightMm: 4.75,
  },

  /** Height of the complete base including the bridge tying feet together (mm). */
  baseHeightMm: 7,

  /** Baseplate socket profile, bottom to top (mm). */
  baseplateProfile: {
    bottomChamferMm: 0.7,
    verticalMm: 1.8,
    topChamferMm: 2.15,
    /** Height of the profile: 0.7 + 1.8 + 2.15. */
    heightMm: 4.65,
  },

  /** Minimum baseplate height: socket profile plus clearance (mm). */
  baseplateMinHeightMm: 5,

  /** Outer corner radius of a baseplate (mm) — 8 mm diameter. */
  baseplateCornerRadiusMm: 4,

  /** Optional stacking lip profile (mm). */
  stackingLip: {
    bottomChamferMm: 0.7,
    verticalMm: 1.8,
    topChamferMm: 1.9,
    /** Height added by the lip: 0.7 + 1.8 + 1.9. */
    heightMm: 4.4,
  },

  /** Standard magnet and screw hardware. */
  hardware: {
    magnetDiameterMm: 6,
    magnetThicknessMm: 2,
    magnetHoleDiameterMm: 6.5,
    magnetHoleDepthMm: 2.4,
    screwHoleDiameterMm: 3,
    /** Hole centres sit 8 mm from each side of a 1U cell → 26 mm apart. */
    holeInsetFromEdgeMm: 8,
    holeSpacingMm: 26,
  },
} as const;

export type GridfinitySpec = typeof GRIDFINITY_SPEC;

/* -------------------------------------------------------------------------- */
/* Limits (application constraints, not part of the specification)            */
/* -------------------------------------------------------------------------- */

export const LIMITS = {
  /** Smallest bin footprint in grid units. */
  minBinUnits: 1,
  /** Largest bin footprint along one axis in grid units. */
  maxBinUnits: 20,
  /** Smallest bin height in height units (a 1U bin is just the 7 mm base). */
  minBinHeightUnits: 1,
  /** Largest bin height in height units (24U = 168 mm). */
  maxBinHeightUnits: 24,
  /** Smallest organizer footprint along one axis in grid units. */
  minLayoutUnits: 1,
  /** Largest organizer footprint along one axis in grid units (100U = 4.2 m). */
  maxLayoutUnits: 100,
  /** Maximum number of bins per layout (keeps storage and rendering bounded). */
  maxBinsPerLayout: 5000,
  /** Maximum number of layouts. */
  maxLayouts: 200,
  maxNameLength: 120,
  maxTextLength: 2000,
  maxTags: 32,
  maxTagLength: 40,
} as const;

/* -------------------------------------------------------------------------- */
/* Baseplate styles                                                           */
/* -------------------------------------------------------------------------- */

export interface BaseplateStyleDefinition {
  id: BaseplateStyleId;
  label: string;
  /** Material added beneath the 5 mm socket (mm). */
  extraThicknessMm: number;
  description: string;
}

export type BaseplateStyleId = 'thin' | 'weighted' | 'screw-together' | 'none';

/**
 * Baseplate styles. `extraThicknessMm` values are those of Gridfinity Rebuilt
 * OpenSCAD (`calculate_offset()` in gridfinity-rebuilt-baseplate.scad):
 * thin = 0, weighted = 6.4 mm (`bp_h_bot`), screw-together = 6.75 mm.
 * "none" models bins placed straight into a drawer without a baseplate.
 */
export const BASEPLATE_STYLES: readonly BaseplateStyleDefinition[] = [
  {
    id: 'thin',
    label: 'Thin (standard)',
    extraThicknessMm: 0,
    description: 'Open-frame baseplate, 5 mm tall. The most common style.',
  },
  {
    id: 'weighted',
    label: 'Weighted',
    extraThicknessMm: 6.4,
    description: 'Adds a 6.4 mm bottom with pockets for weights (11.4 mm total).',
  },
  {
    id: 'screw-together',
    label: 'Screw-together',
    extraThicknessMm: 6.75,
    description: 'Adds a 6.75 mm bottom with connector screws (11.75 mm total).',
  },
  {
    id: 'none',
    label: 'No baseplate',
    extraThicknessMm: 0,
    description: 'Bins sit directly on the drawer floor. Footprint still follows the 42 mm grid.',
  },
] as const;

export const DEFAULT_BASEPLATE_STYLE: BaseplateStyleId = 'thin';

export function getBaseplateStyle(id: BaseplateStyleId): BaseplateStyleDefinition {
  return BASEPLATE_STYLES.find((s) => s.id === id) ?? BASEPLATE_STYLES[0]!;
}

/* -------------------------------------------------------------------------- */
/* Presets                                                                    */
/* -------------------------------------------------------------------------- */

export interface SizePreset {
  /** Footprint along X in grid units. */
  w: number;
  /** Footprint along Y in grid units. */
  d: number;
}

/**
 * Quick-add footprints shown in the library. Extend this list to add more
 * presets — the UI renders whatever is here. Users can also save their own.
 */
export const COMMON_SIZE_PRESETS: readonly SizePreset[] = [
  { w: 1, d: 1 },
  { w: 1, d: 2 },
  { w: 1, d: 3 },
  { w: 1, d: 4 },
  { w: 2, d: 2 },
  { w: 2, d: 3 },
  { w: 2, d: 4 },
  { w: 2, d: 5 },
  { w: 3, d: 3 },
  { w: 3, d: 4 },
  { w: 3, d: 5 },
  { w: 4, d: 4 },
  { w: 4, d: 6 },
  { w: 5, d: 5 },
  { w: 6, d: 6 },
] as const;

/** Common heights, in height units, offered as quick picks. */
export const COMMON_HEIGHT_UNITS: readonly number[] = [2, 3, 4, 6, 8, 10, 12] as const;

export const DEFAULT_BIN_HEIGHT_UNITS = 3;
export const DEFAULT_LAYOUT_SIZE = { cols: 8, rows: 6 } as const;
