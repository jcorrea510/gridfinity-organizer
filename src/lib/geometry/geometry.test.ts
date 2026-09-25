import { describe, expect, it } from 'vitest';
import { alignRects, distributeRects } from '@/lib/geometry/align';
import {
  checkPlacement,
  findConflicts,
  findFreeSpot,
  findFreeSpotForGroup,
  OccupancyGrid,
} from '@/lib/geometry/placement';
import {
  boundsOf,
  clampDeltaToGrid,
  clampRectToGrid,
  normalizeRotation,
  rectInBounds,
  rectsOverlap,
  rotateRectCw,
} from '@/lib/geometry/rect';

const grid = { cols: 10, rows: 8 };

describe('rects', () => {
  it('detects overlap but treats touching edges as free', () => {
    const a = { x: 0, y: 0, w: 2, d: 2 };
    expect(rectsOverlap(a, { x: 1, y: 1, w: 2, d: 2 })).toBe(true);
    expect(rectsOverlap(a, { x: 2, y: 0, w: 1, d: 1 })).toBe(false);
    expect(rectsOverlap(a, { x: 0, y: 2, w: 1, d: 1 })).toBe(false);
    expect(rectsOverlap(a, { x: 1, y: 1, w: 1, d: 1 })).toBe(true);
  });

  it('checks bounds', () => {
    expect(rectInBounds({ x: 8, y: 6, w: 2, d: 2 }, grid)).toBe(true);
    expect(rectInBounds({ x: 9, y: 6, w: 2, d: 2 }, grid)).toBe(false);
    expect(rectInBounds({ x: -1, y: 0, w: 1, d: 1 }, grid)).toBe(false);
  });

  it('computes bounds', () => {
    expect(boundsOf([])).toBeNull();
    expect(
      boundsOf([
        { x: 1, y: 2, w: 2, d: 1 },
        { x: 4, y: 0, w: 1, d: 5 },
      ]),
    ).toEqual({ x: 1, y: 0, w: 4, d: 5 });
  });

  it('clamps deltas and rects into the grid', () => {
    const rects = [{ x: 7, y: 5, w: 2, d: 2 }];
    expect(clampDeltaToGrid(rects, 5, 5, grid)).toEqual({ x: 1, y: 1 });
    expect(clampDeltaToGrid(rects, -20, 0, grid)).toEqual({ x: -7, y: 0 });
    expect(clampRectToGrid({ x: 9, y: -1, w: 3, d: 1 }, grid)).toEqual({ x: 7, y: 0, w: 3, d: 1 });
  });

  it('normalises rotations', () => {
    expect(normalizeRotation(0)).toBe(0);
    expect(normalizeRotation(450)).toBe(90);
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(100)).toBe(90);
  });

  it('rotates around the centre, swapping width and depth', () => {
    const r = rotateRectCw({ x: 2, y: 2, w: 3, d: 1, rotation: 0 as const });
    expect(r).toEqual({ x: 3, y: 1, w: 1, d: 3, rotation: 90 });
    const back = rotateRectCw(r);
    expect(back.w).toBe(3);
    expect(back.d).toBe(1);
    expect(back.rotation).toBe(180);
  });
});

describe('occupancy grid', () => {
  it('counts coverage and ignores out-of-grid cells', () => {
    const occ = new OccupancyGrid({ cols: 4, rows: 4 }, [
      { x: 0, y: 0, w: 2, d: 2 },
      { x: 1, y: 1, w: 2, d: 2 },
      { x: 3, y: 3, w: 3, d: 3 },
    ]);
    expect(occ.countAt(1, 1)).toBe(2);
    expect(occ.countAt(0, 0)).toBe(1);
    expect(occ.countAt(3, 0)).toBe(0);
    expect(occ.occupiedCellCount()).toBe(8);
    expect(occ.isFree({ x: 3, y: 0, w: 1, d: 2 })).toBe(true);
    occ.remove({ x: 1, y: 1, w: 2, d: 2 });
    expect(occ.countAt(1, 1)).toBe(1);
  });
});

describe('placement validation', () => {
  const stationary = [
    { x: 0, y: 0, w: 2, d: 2 },
    { x: 4, y: 4, w: 1, d: 1 },
  ];

  it('accepts free, in-bounds placements', () => {
    expect(checkPlacement([{ x: 2, y: 0, w: 2, d: 2 }], stationary, grid, false).valid).toBe(true);
  });

  it('rejects collisions unless overlap is allowed', () => {
    const moving = [{ x: 1, y: 1, w: 2, d: 2 }];
    const strict = checkPlacement(moving, stationary, grid, false);
    expect(strict.valid).toBe(false);
    expect(strict.collisions).toEqual([0]);
    expect(checkPlacement(moving, stationary, grid, true).valid).toBe(true);
  });

  it('always rejects out-of-bounds placements', () => {
    const r = checkPlacement([{ x: 9, y: 0, w: 2, d: 1 }], stationary, grid, true);
    expect(r.valid).toBe(false);
    expect(r.outOfBounds).toEqual([0]);
  });

  it('rejects moving rects that collide with each other', () => {
    const r = checkPlacement(
      [
        { x: 5, y: 0, w: 2, d: 1 },
        { x: 6, y: 0, w: 2, d: 1 },
      ],
      stationary,
      grid,
      false,
    );
    expect(r.valid).toBe(false);
    expect(r.collisions).toEqual([1]);
  });

  it('finds conflicting bins', () => {
    const bins = [
      { id: 'a', x: 0, y: 0, w: 2, d: 2 },
      { id: 'b', x: 1, y: 1, w: 2, d: 2 },
      { id: 'c', x: 5, y: 5, w: 1, d: 1 },
      { id: 'd', x: 9, y: 7, w: 2, d: 1 },
    ];
    expect([...findConflicts(bins, grid, false)].sort()).toEqual(['a', 'b', 'd']);
    expect([...findConflicts(bins, grid, true)]).toEqual(['d']);
  });
});

describe('free-space search', () => {
  it('fills in reading order', () => {
    const occ = new OccupancyGrid(grid, [{ x: 0, y: 0, w: 2, d: 1 }]);
    expect(findFreeSpot({ w: 1, d: 1 }, occ, grid)).toEqual({ x: 2, y: 0 });
    expect(findFreeSpot({ w: 10, d: 1 }, occ, grid)).toEqual({ x: 0, y: 1 });
  });

  it('prefers the spot nearest a point', () => {
    const occ = new OccupancyGrid(grid, [{ x: 5, y: 5, w: 1, d: 1 }]);
    const spot = findFreeSpot({ w: 1, d: 1 }, occ, grid, { x: 5, y: 5 });
    expect(spot).not.toBeNull();
    expect(Math.abs(spot!.x - 5) + Math.abs(spot!.y - 5)).toBe(1);
  });

  it('returns null when nothing fits', () => {
    const occ = new OccupancyGrid({ cols: 2, rows: 2 }, [{ x: 0, y: 0, w: 2, d: 2 }]);
    expect(findFreeSpot({ w: 1, d: 1 }, occ, { cols: 2, rows: 2 })).toBeNull();
    expect(
      findFreeSpot({ w: 3, d: 1 }, new OccupancyGrid({ cols: 2, rows: 2 }), { cols: 2, rows: 2 }),
    ).toBeNull();
  });

  it('moves a group together to the nearest free location', () => {
    const occ = new OccupancyGrid(grid, [{ x: 0, y: 0, w: 4, d: 1 }]);
    const group = [
      { x: 0, y: 0, w: 1, d: 1 },
      { x: 1, y: 0, w: 1, d: 1 },
    ];
    expect(findFreeSpotForGroup(group, occ, grid)).toEqual({ x: 0, y: 1 });
    expect(findFreeSpotForGroup(group, occ, grid, { x: 4, y: 0 })).toEqual({ x: 4, y: 0 });
  });
});

describe('align & distribute', () => {
  const rects = [
    { x: 1, y: 1, w: 1, d: 1 },
    { x: 4, y: 3, w: 2, d: 2 },
    { x: 2, y: 6, w: 1, d: 1 },
  ];

  it('aligns to the selection edges', () => {
    expect(alignRects(rects, 'left').map((r) => r.x)).toEqual([1, 1, 1]);
    expect(alignRects(rects, 'right').map((r) => r.x + r.w)).toEqual([6, 6, 6]);
    expect(alignRects(rects, 'top').map((r) => r.y)).toEqual([1, 1, 1]);
    expect(alignRects(rects, 'bottom').map((r) => r.y + r.d)).toEqual([7, 7, 7]);
    expect(alignRects(rects, 'center-x').map((r) => r.x)).toEqual([3, 2, 3]);
  });

  it('distributes with equal integer gaps, keeping the ends fixed', () => {
    const row = [
      { x: 0, y: 0, w: 1, d: 1 },
      { x: 1, y: 0, w: 1, d: 1 },
      { x: 9, y: 0, w: 1, d: 1 },
    ];
    const out = distributeRects(row, 'horizontal');
    expect(out.map((r) => r.x)).toEqual([0, 5, 9]);
  });

  it('spreads remainders one cell at a time', () => {
    const row = [
      { x: 0, y: 0, w: 1, d: 1 },
      { x: 1, y: 2, w: 1, d: 1 },
      { x: 2, y: 4, w: 1, d: 1 },
      { x: 0, y: 8, w: 1, d: 1 },
    ];
    const out = distributeRects(row, 'vertical');
    // span 0..9, sizes 4 → free 5 over 3 gaps → 2, 2, 1
    expect(out.map((r) => r.y)).toEqual([0, 3, 6, 8]);
  });

  it('leaves fewer than three rects unchanged', () => {
    const two = rects.slice(0, 2);
    expect(distributeRects(two, 'horizontal')).toEqual(two);
  });
});
