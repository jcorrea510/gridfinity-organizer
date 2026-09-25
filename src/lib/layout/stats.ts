/**
 * Live layout statistics. Pure and O(bins + cells), so it can run on every
 * edit even for large layouts.
 */
import { OccupancyGrid, findConflicts } from '@/lib/geometry/placement';
import { rectInBounds } from '@/lib/geometry/rect';
import {
  baseplateHeightMm,
  baseplateSizeMm,
  binHeightMm,
  drawerFit,
  type DrawerFit,
  seatedBinTopMm,
} from '@/lib/gridfinity/dimensions';
import type { Layout } from '@/types/layout';

export interface LayoutStats {
  binCount: number;
  totalCells: number;
  /** Distinct cells covered by at least one bin (inside the grid). */
  occupiedCells: number;
  emptyCells: number;
  /** occupiedCells / totalCells, 0…1. */
  utilization: number;
  /** Baseplate footprint (mm). */
  widthMm: number;
  depthMm: number;
  /** Tallest bin in height units, 0 when empty. */
  maxHeightUnits: number;
  /** Tallest bin height including its lip (mm), 0 when empty. */
  maxBinHeightMm: number;
  /** Baseplate height (mm). */
  baseplateHeightMm: number;
  /** Overall height of the organizer above the drawer floor (mm). */
  overallHeightMm: number;
  /** Ids of bins that overlap or sit outside the grid. */
  conflictIds: Set<string>;
  outOfBoundsCount: number;
  /** Fit against the drawer, when drawer dimensions are set. */
  drawer: DrawerFit | null;
}

export function computeLayoutStats(layout: Layout): LayoutStats {
  const { grid, bins, settings } = layout;
  const totalCells = grid.cols * grid.rows;
  const occupancy = new OccupancyGrid(grid, bins);
  const occupiedCells = occupancy.occupiedCellCount();

  let maxHeightUnits = 0;
  let maxBinHeightMm = 0;
  let maxSeatedTop = 0;
  let outOfBoundsCount = 0;
  for (const b of bins) {
    if (b.h > maxHeightUnits) maxHeightUnits = b.h;
    const hMm = binHeightMm(b.h, b.stackingLip);
    if (hMm > maxBinHeightMm) maxBinHeightMm = hMm;
    const top = seatedBinTopMm(b, settings.baseplateStyle);
    if (top > maxSeatedTop) maxSeatedTop = top;
    if (!rectInBounds(b, grid)) outOfBoundsCount++;
  }

  const plateHeight = baseplateHeightMm(settings.baseplateStyle);
  const overallHeightMm = Math.max(plateHeight, maxSeatedTop);
  const { widthMm, depthMm } = baseplateSizeMm(grid);

  return {
    binCount: bins.length,
    totalCells,
    occupiedCells,
    emptyCells: totalCells - occupiedCells,
    utilization: totalCells > 0 ? occupiedCells / totalCells : 0,
    widthMm,
    depthMm,
    maxHeightUnits,
    maxBinHeightMm,
    baseplateHeightMm: plateHeight,
    overallHeightMm,
    conflictIds: findConflicts(bins, grid, settings.allowOverlap),
    outOfBoundsCount,
    drawer: settings.drawer ? drawerFit(settings.drawer, grid, overallHeightMm) : null,
  };
}

export interface SelectionSummary {
  count: number;
  /** Bounding box of the selection in grid units. */
  bounds: { x: number; y: number; w: number; d: number } | null;
  /** Sum of the selected bins' footprints in cells. */
  cells: number;
  maxHeightUnits: number;
}

export function summarizeSelection(layout: Layout, ids: ReadonlySet<string>): SelectionSummary {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let cells = 0;
  let count = 0;
  let maxHeightUnits = 0;
  for (const b of layout.bins) {
    if (!ids.has(b.id)) continue;
    count++;
    cells += b.w * b.d;
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.d);
    maxHeightUnits = Math.max(maxHeightUnits, b.h);
  }
  return {
    count,
    bounds: count ? { x: minX, y: minY, w: maxX - minX, d: maxY - minY } : null,
    cells,
    maxHeightUnits,
  };
}
