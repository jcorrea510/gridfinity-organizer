import type { BaseplateStyleId } from '@/config/gridfinity';

/**
 * Domain model.
 *
 * All positions and sizes are expressed in integer Gridfinity units; millimetre
 * values are always *derived* (see `src/lib/gridfinity/dimensions.ts`) and never
 * stored. This keeps the model exact and makes it trivial to re-derive physical
 * dimensions if the specification constants are ever refined.
 *
 * The model is plain, JSON-serialisable data so it can be persisted locally
 * today and stored in a database or sent over the network later without
 * translation.
 */

export type Rotation = 0 | 90 | 180 | 270;

export const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];

/** Identifier of an entry in the bin colour palette (`src/config/palette.ts`). */
export type BinColorId =
  'neutral' | 'slate' | 'blue' | 'teal' | 'green' | 'amber' | 'orange' | 'red' | 'violet' | 'pink';

export interface Bin {
  /** Stable unique identifier. */
  id: string;
  /** Column of the bin's top-left cell (0-based, grows to the right). */
  x: number;
  /** Row of the bin's top-left cell (0-based, grows toward the front). */
  y: number;
  /** Footprint along the X axis, in grid units, as placed on the grid. */
  w: number;
  /** Footprint along the Y axis, in grid units, as placed on the grid. */
  d: number;
  /** Height in Gridfinity height units (7 mm each). */
  h: number;
  /**
   * Which way the bin's front (label side) faces. 0 = front faces +Y (toward
   * the viewer / drawer front). `w`/`d` are always the grid-aligned extents, so
   * a rotated bin's model dimensions are derived with `binModelSize()`.
   */
  rotation: Rotation;
  /** Whether the bin has the optional stacking lip (+4.4 mm). */
  stackingLip: boolean;
  name: string;
  contents: string;
  category: string;
  notes: string;
  tags: string[];
  color: BinColorId;
  /**
   * Saved bin design (see `src/types/design.ts`) this bin was placed from, if
   * any. Used to generate its print file with the same compartments, label
   * tab, magnets and so on. Optional; absent for plain bins.
   */
  designId?: string;
}

export interface LayoutSettings {
  /** Allow bins to overlap each other. Off by default. */
  allowOverlap: boolean;
  /** Snap dragged bins cell-by-cell (on) or glide freely with a snapped target (off). */
  snapToGrid: boolean;
  /** Baseplate style — affects overall height calculations only. */
  baseplateStyle: BaseplateStyleId;
  /**
   * Optional interior dimensions of the drawer/box the organizer goes into.
   * Used to show how well the grid fits.
   */
  drawer: DrawerDimensions | null;
}

export interface DrawerDimensions {
  widthMm: number;
  depthMm: number;
  /** Usable interior height; 0 when unknown. */
  heightMm: number;
}

export interface Layout {
  id: string;
  name: string;
  description: string;
  /** Organizer footprint in grid units. */
  grid: GridSize;
  /** Bins in paint order (later bins draw on top when overlap is allowed). */
  bins: Bin[];
  settings: LayoutSettings;
  /** ISO-8601 timestamps. */
  createdAt: string;
  updatedAt: string;
}

export interface GridSize {
  /** Number of grid units along X. */
  cols: number;
  /** Number of grid units along Y. */
  rows: number;
}

/** Editable bin metadata (everything except geometry and identity). */
export type BinMetadata = Pick<
  Bin,
  'name' | 'contents' | 'category' | 'notes' | 'tags' | 'color' | 'stackingLip'
>;

/** Geometry fields of a bin. */
export type BinGeometry = Pick<Bin, 'x' | 'y' | 'w' | 'd' | 'h' | 'rotation'>;

export type BinPatch = Partial<Omit<Bin, 'id'>>;
