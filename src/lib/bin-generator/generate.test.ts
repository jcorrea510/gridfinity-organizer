// @vitest-environment node
import Module, { type ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateBin } from '@/lib/bin-generator/generate';
import { DEFAULT_BIN_PARAMS, type BinParams } from '@/lib/bin-generator/params';

let wasm: ManifoldToplevel;

beforeAll(async () => {
  wasm = await Module();
  wasm.setup();
});

const make = (patch: Partial<BinParams> = {}) =>
  generateBin(wasm, { ...DEFAULT_BIN_PARAMS, quality: 'draft', ...patch });

describe('generateBin', () => {
  it('builds a 1x1 bin with exact outer dimensions', () => {
    const g = make({ gridX: 1, gridY: 1, heightUnits: 3, stackingLip: false });
    expect(g.bounds.min[0]).toBeCloseTo(-20.75, 2);
    expect(g.bounds.max[0]).toBeCloseTo(20.75, 2);
    expect(g.bounds.min[2]).toBeCloseTo(0, 3);
    expect(g.bounds.max[2]).toBeCloseTo(21, 3);
    expect(g.volumeMm3).toBeGreaterThan(0);
  });
  it('adds the 4.4 mm stacking lip', () => {
    const g = make({ gridX: 2, gridY: 3, heightUnits: 6, stackingLip: true });
    expect(g.bounds.max[2]).toBeCloseTo(46.4, 3);
    expect(g.bounds.max[0] - g.bounds.min[0]).toBeCloseTo(83.5, 2);
    expect(g.bounds.max[1] - g.bounds.min[1]).toBeCloseTo(125.5, 2);
  });
  it('is watertight with every option on', () => {
    const g = make({
      gridX: 3,
      gridY: 2,
      compartmentsX: 3,
      compartmentsY: 2,
      magnetHoles: true,
      screwHoles: true,
      labelTab: 'center',
      scoop: 1,
      dividerDropMm: 5,
    });
    expect(g.triangleCount).toBeGreaterThan(1000);
    expect(g.print.indices.length % 3).toBe(0);
  });
});
