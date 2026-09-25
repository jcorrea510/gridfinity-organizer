import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '@/data/templates';
import { findConflicts } from '@/lib/geometry/placement';
import { createBin, createLayout, uniqueName } from '@/lib/layout/factory';
import {
  addBin,
  addBinAt,
  alignBins,
  clearBins,
  distributeBins,
  duplicateBins,
  insertBinGroup,
  minimumGridFor,
  moveBins,
  normalizeTags,
  removeBins,
  rotateBins,
  setBinGeometry,
  setBinRotation,
  setGridSize,
  trimGridToBins,
  updateBinsMeta,
  updateSettings,
  type OpResult,
} from '@/lib/layout/operations';
import type { Layout } from '@/types/layout';

function unwrap(r: OpResult): Layout {
  if (!r.ok) throw new Error(r.error);
  return r.layout;
}

function layoutWith(...bins: Parameters<typeof createBin>[0][]): Layout {
  return createLayout('Test', { grid: { cols: 6, rows: 4 }, bins: bins.map((b) => createBin(b)) });
}

describe('adding bins', () => {
  it('places new bins in reading order', () => {
    let l = createLayout('A', { grid: { cols: 4, rows: 2 } });
    l = unwrap(addBin(l, { w: 2, d: 1, h: 3 }));
    l = unwrap(addBin(l, { w: 2, d: 1, h: 3 }));
    l = unwrap(addBin(l, { w: 1, d: 1, h: 3 }));
    expect(l.bins.map((b) => [b.x, b.y])).toEqual([
      [0, 0],
      [2, 0],
      [0, 1],
    ]);
  });

  it('returns the new bin as the selection', () => {
    const r = addBin(createLayout('A'), { w: 1, d: 1, h: 3, meta: { name: 'M3 Screws' } });
    expect(r.ok && r.selection).toEqual([r.ok && r.layout.bins[0]!.id]);
    expect(r.ok && r.layout.bins[0]!.name).toBe('M3 Screws');
  });

  it('refuses bins larger than the grid or when full', () => {
    const l = createLayout('A', { grid: { cols: 2, rows: 2 } });
    expect(addBin(l, { w: 3, d: 1, h: 3 }).ok).toBe(false);
    const full = unwrap(addBin(l, { w: 2, d: 2, h: 3 }));
    const r = addBin(full, { w: 1, d: 1, h: 3 });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/No free space/);
  });

  it('allows stacking when overlap is enabled', () => {
    const l = createLayout('A', { grid: { cols: 2, rows: 2 }, settings: { allowOverlap: true } });
    const full = unwrap(addBin(l, { w: 2, d: 2, h: 3 }));
    expect(unwrap(addBin(full, { w: 1, d: 1, h: 3 })).bins).toHaveLength(2);
  });

  it('sanitises invalid sizes', () => {
    const l = unwrap(addBin(createLayout('A'), { w: 0, d: 2.6, h: 99 }));
    expect(l.bins[0]).toMatchObject({ w: 1, d: 3, h: 24 });
  });

  it('drops at a requested cell, or the nearest free one', () => {
    const l = layoutWith({ x: 2, y: 2, w: 1, d: 1 });
    const exact = unwrap(addBinAt(l, { w: 1, d: 1, h: 3 }, { x: 4, y: 1 }));
    expect(exact.bins[1]).toMatchObject({ x: 4, y: 1 });
    const nearest = unwrap(addBinAt(l, { w: 1, d: 1, h: 3 }, { x: 2, y: 2 }));
    const added = nearest.bins[1]!;
    expect(Math.abs(added.x - 2) + Math.abs(added.y - 2)).toBe(1);
  });
});

describe('moving & editing bins', () => {
  it('moves bins and rejects collisions and out-of-bounds moves', () => {
    const l = layoutWith({ id: 'a', x: 0, y: 0, w: 1, d: 1 }, { id: 'b', x: 2, y: 0, w: 1, d: 1 });
    expect(unwrap(moveBins(l, ['a'], 1, 1)).bins[0]).toMatchObject({ x: 1, y: 1 });
    const blocked = moveBins(l, ['a'], 2, 0);
    expect(blocked.ok).toBe(false);
    expect(!blocked.ok && blocked.error).toMatch(/Blocked by/);
    expect(moveBins(l, ['a'], -1, 0).ok).toBe(false);
    // Moving both together past each other is fine.
    expect(unwrap(moveBins(l, ['a', 'b'], 1, 0)).bins.map((b) => b.x)).toEqual([1, 3]);
  });

  it('does not mutate the input layout', () => {
    const l = layoutWith({ id: 'a', x: 0, y: 0, w: 1, d: 1 });
    const snapshot = JSON.stringify(l);
    unwrap(moveBins(l, ['a'], 1, 0));
    expect(JSON.stringify(l)).toBe(snapshot);
  });

  it('keeps unchanged bins referentially equal (cheap history, memoised rendering)', () => {
    const l = layoutWith({ id: 'a', x: 0, y: 0, w: 1, d: 1 }, { id: 'b', x: 3, y: 0, w: 1, d: 1 });
    const next = unwrap(moveBins(l, ['a'], 1, 0));
    expect(next.bins[1]).toBe(l.bins[1]);
  });

  it('resizes and nudges back into the grid near edges', () => {
    const l = layoutWith({ id: 'a', x: 5, y: 3, w: 1, d: 1 });
    const r = unwrap(setBinGeometry(l, 'a', { w: 3, d: 2 }));
    expect(r.bins[0]).toMatchObject({ x: 3, y: 2, w: 3, d: 2 });
  });

  it('rejects resizes that collide', () => {
    const l = layoutWith({ id: 'a', x: 0, y: 0, w: 1, d: 1 }, { id: 'b', x: 1, y: 0, w: 1, d: 1 });
    expect(setBinGeometry(l, 'a', { w: 2 }).ok).toBe(false);
    expect(setBinGeometry(l, 'a', { d: 2 }).ok).toBe(true);
  });

  it('updates metadata without touching geometry', () => {
    const l = layoutWith({ id: 'a', x: 0, y: 0, w: 1, d: 1 });
    const r = unwrap(
      updateBinsMeta(l, ['a'], {
        name: 'M3 Screws',
        tags: ['m3', ' M3 ', 'screws'],
        x: 5,
      } as never),
    );
    expect(r.bins[0]).toMatchObject({ name: 'M3 Screws', tags: ['m3', 'screws'], x: 0 });
  });

  it('normalises tags', () => {
    expect(normalizeTags(['  a ', 'A', 'b', '', 'c  d'])).toEqual(['a', 'b', 'c d']);
  });

  it('removes and clears bins', () => {
    const l = layoutWith({ id: 'a', x: 0, y: 0, w: 1, d: 1 }, { id: 'b', x: 1, y: 0, w: 1, d: 1 });
    expect(unwrap(removeBins(l, ['a'])).bins.map((b) => b.id)).toEqual(['b']);
    expect(unwrap(clearBins(l)).bins).toEqual([]);
    expect(clearBins(unwrap(clearBins(l))).ok).toBe(false);
  });
});

describe('duplicate, paste, rotate', () => {
  it('duplicates next to the originals with new ids', () => {
    const l = layoutWith({ id: 'a', x: 0, y: 0, w: 2, d: 1, name: 'Nuts' });
    const r = duplicateBins(l, ['a']);
    const next = unwrap(r);
    expect(next.bins).toHaveLength(2);
    const copy = next.bins[1]!;
    expect(copy.id).not.toBe('a');
    expect(copy).toMatchObject({ x: 2, y: 0, name: 'Nuts' });
    expect(r.ok && r.selection).toEqual([copy.id]);
  });

  it('pastes groups at a target, preserving arrangement', () => {
    const l = layoutWith();
    const group = [
      createBin({ x: 10, y: 10, w: 1, d: 1 }),
      createBin({ x: 12, y: 10, w: 1, d: 1 }),
    ];
    const next = unwrap(insertBinGroup(l, group, { x: 1, y: 1 }));
    expect(next.bins.map((b) => [b.x, b.y])).toEqual([
      [1, 1],
      [3, 1],
    ]);
  });

  it('rotates around the centre and falls back when blocked', () => {
    const l = createLayout('R', {
      grid: { cols: 4, rows: 4 },
      bins: [createBin({ id: 'a', x: 0, y: 1, w: 3, d: 1 })],
    });
    const r = unwrap(rotateBins(l, ['a'])).bins[0]!;
    expect(r).toMatchObject({ x: 1, y: 0, w: 1, d: 3, rotation: 90 });
    // Near an edge the centred rotation would leave the grid; it is nudged in.
    const edge = createLayout('E', {
      grid: { cols: 4, rows: 2 },
      bins: [createBin({ id: 'a', x: 0, y: 0, w: 2, d: 1 })],
    });
    expect(unwrap(rotateBins(edge, ['a'])).bins[0]).toMatchObject({ w: 1, d: 2, x: 0, y: 0 });
  });

  it('sets rotation directly: quarter turns swap the footprint, half turns do not', () => {
    const l = createLayout('R', {
      grid: { cols: 6, rows: 6 },
      bins: [createBin({ id: 'a', x: 1, y: 2, w: 3, d: 1 })],
    });
    const half = unwrap(setBinRotation(l, 'a', 180)).bins[0]!;
    expect(half).toMatchObject({ x: 1, y: 2, w: 3, d: 1, rotation: 180 });
    const quarter = unwrap(setBinRotation(l, 'a', 270)).bins[0]!;
    expect(quarter).toMatchObject({ x: 2, y: 1, w: 1, d: 3, rotation: 270 });
    expect(setBinRotation(l, 'a', 0).ok).toBe(false);
  });

  it('aligns and distributes', () => {
    const l = createLayout('A', {
      grid: { cols: 10, rows: 10 },
      bins: [
        createBin({ id: 'a', x: 0, y: 0, w: 1, d: 1 }),
        createBin({ id: 'b', x: 3, y: 2, w: 1, d: 1 }),
        createBin({ id: 'c', x: 9, y: 4, w: 1, d: 1 }),
      ],
    });
    expect(unwrap(alignBins(l, ['a', 'b', 'c'], 'top')).bins.map((b) => b.y)).toEqual([0, 0, 0]);
    expect(unwrap(distributeBins(l, ['a', 'b', 'c'], 'horizontal')).bins.map((b) => b.x)).toEqual([
      0, 5, 9,
    ]);
    expect(alignBins(l, ['a'], 'left').ok).toBe(false);
  });

  it('refuses to align into a collision', () => {
    const l = createLayout('A', {
      grid: { cols: 10, rows: 10 },
      bins: [
        createBin({ id: 'a', x: 0, y: 0, w: 1, d: 1 }),
        createBin({ id: 'b', x: 0, y: 3, w: 1, d: 1 }),
      ],
    });
    expect(alignBins(l, ['a', 'b'], 'top').ok).toBe(false);
  });
});

describe('layout-level edits', () => {
  it('resizes the grid but never below the bins', () => {
    const l = layoutWith({ x: 4, y: 2, w: 2, d: 2 });
    expect(minimumGridFor(l)).toEqual({ cols: 6, rows: 4 });
    expect(unwrap(setGridSize(l, { cols: 12, rows: 9 })).grid).toEqual({ cols: 12, rows: 9 });
    const r = setGridSize(l, { cols: 5, rows: 4 });
    expect(r.ok).toBe(false);
    expect(unwrap(trimGridToBins(unwrap(setGridSize(l, { cols: 12, rows: 9 })))).grid).toEqual({
      cols: 6,
      rows: 4,
    });
  });

  it('updates settings', () => {
    const l = unwrap(updateSettings(createLayout('A'), { allowOverlap: true }));
    expect(l.settings.allowOverlap).toBe(true);
  });

  it('generates unique names', () => {
    expect(uniqueName('Shop', ['Garage'])).toBe('Shop');
    expect(uniqueName('Shop', ['shop', 'Shop 2'])).toBe('Shop 3');
    expect(uniqueName('Shop', ['Shop'], 'copy')).toBe('Shop (copy)');
    expect(uniqueName('Shop', ['Shop', 'Shop (copy)'], 'copy')).toBe('Shop (copy 2)');
  });
});

describe('templates', () => {
  it.each(TEMPLATES.map((t) => [t.name, t] as const))('%s is conflict-free', (_name, t) => {
    const layout = t.build();
    expect(layout.bins.length).toBeGreaterThan(0);
    expect(findConflicts(layout.bins, layout.grid, false).size).toBe(0);
  });
});
