import { describe, expect, it } from 'vitest';
import { createBin, createLayout } from '@/lib/layout/factory';
import {
  binMatchesFilter,
  binMatchesQuery,
  collectCategories,
  collectTags,
  filterBins,
} from '@/lib/layout/search';
import { computeLayoutStats, summarizeSelection } from '@/lib/layout/stats';

describe('layout statistics', () => {
  it('computes occupancy, footprint and heights', () => {
    const layout = createLayout('S', {
      grid: { cols: 10, rows: 8 },
      bins: [
        createBin({ x: 0, y: 0, w: 2, d: 2, h: 3 }),
        createBin({ x: 2, y: 0, w: 1, d: 3, h: 6, stackingLip: false }),
      ],
    });
    const s = computeLayoutStats(layout);
    expect(s.binCount).toBe(2);
    expect(s.totalCells).toBe(80);
    expect(s.occupiedCells).toBe(7);
    expect(s.emptyCells).toBe(73);
    expect(s.utilization).toBeCloseTo(7 / 80);
    expect(s.widthMm).toBe(420);
    expect(s.depthMm).toBe(336);
    expect(s.maxHeightUnits).toBe(6);
    expect(s.maxBinHeightMm).toBe(42);
    expect(s.baseplateHeightMm).toBe(5);
    expect(s.overallHeightMm).toBe(42);
    expect(s.conflictIds.size).toBe(0);
  });

  it('counts overlapping cells once and flags conflicts', () => {
    const layout = createLayout('S', {
      grid: { cols: 4, rows: 4 },
      bins: [
        createBin({ id: 'a', x: 0, y: 0, w: 2, d: 2 }),
        createBin({ id: 'b', x: 1, y: 1, w: 2, d: 2 }),
      ],
    });
    const s = computeLayoutStats(layout);
    expect(s.occupiedCells).toBe(7);
    expect([...s.conflictIds].sort()).toEqual(['a', 'b']);
  });

  it('handles an empty layout', () => {
    const s = computeLayoutStats(createLayout('E', { grid: { cols: 3, rows: 2 } }));
    expect(s).toMatchObject({
      binCount: 0,
      occupiedCells: 0,
      utilization: 0,
      maxHeightUnits: 0,
      overallHeightMm: 5,
    });
  });

  it('reports drawer fit', () => {
    const layout = createLayout('D', {
      grid: { cols: 10, rows: 7 },
      settings: { drawer: { widthMm: 430, depthMm: 300, heightMm: 20 } },
      bins: [createBin({ h: 3 })],
    });
    const s = computeLayoutStats(layout);
    expect(s.drawer?.fits).toBe(false);
    expect(s.drawer?.spareHeightMm).toBe(-5.4);
  });

  it('summarises a selection', () => {
    const layout = createLayout('S', {
      bins: [
        createBin({ id: 'a', x: 0, y: 0, w: 2, d: 1, h: 2 }),
        createBin({ id: 'b', x: 3, y: 2, w: 1, d: 1, h: 5 }),
      ],
    });
    expect(summarizeSelection(layout, new Set(['a', 'b']))).toEqual({
      count: 2,
      bounds: { x: 0, y: 0, w: 4, d: 3 },
      cells: 3,
      maxHeightUnits: 5,
    });
  });
});

describe('search', () => {
  const bins = [
    createBin({ name: 'M3 Screws', category: 'Fasteners', tags: ['metric'], w: 1, d: 1, h: 3 }),
    createBin({ name: 'M3 Nuts', category: 'Fasteners', w: 1, d: 1 }),
    createBin({ name: 'M3 Washers', category: 'Fasteners', w: 1, d: 2 }),
    createBin({
      name: 'Arduino Parts',
      contents: 'Nano, M3 standoffs',
      category: 'Electronics',
      w: 2,
      d: 3,
      h: 6,
    }),
    createBin({
      name: 'Résistances',
      notes: 'E12 kit',
      category: 'Electronics',
      tags: ['passives'],
    }),
  ];

  it('finds all “M3” bins across name and contents', () => {
    expect(filterBins(bins, { query: 'm3', categories: [], tags: [] }).map((b) => b.name)).toEqual([
      'M3 Screws',
      'M3 Nuts',
      'M3 Washers',
      'Arduino Parts',
    ]);
  });

  it('requires every term to match', () => {
    expect(binMatchesQuery(bins[0]!, 'm3 screws')).toBe(true);
    expect(binMatchesQuery(bins[1]!, 'm3 screws')).toBe(false);
  });

  it('matches sizes, heights, notes, tags and ignores accents', () => {
    expect(binMatchesQuery(bins[3]!, '3x2')).toBe(true);
    expect(binMatchesQuery(bins[3]!, '2×3 6u')).toBe(true);
    expect(binMatchesQuery(bins[4]!, 'resistances e12')).toBe(true);
    expect(binMatchesQuery(bins[4]!, 'passives')).toBe(true);
  });

  it('filters by category and tag', () => {
    expect(
      binMatchesFilter(bins[0]!, { query: '', categories: ['fasteners'], tags: ['METRIC'] }),
    ).toBe(true);
    expect(
      binMatchesFilter(bins[1]!, { query: '', categories: ['Fasteners'], tags: ['metric'] }),
    ).toBe(false);
  });

  it('collects facets by frequency', () => {
    expect(collectCategories(bins)).toEqual([
      { value: 'Fasteners', count: 3 },
      { value: 'Electronics', count: 2 },
    ]);
    expect(collectTags(bins).map((t) => t.value)).toEqual(['metric', 'passives']);
  });
});
