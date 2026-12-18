// @vitest-environment node
/**
 * Property test: every parameter combination builds one closed, solid,
 * correctly sized part, or fails with a clear BinGeometryError.
 */
import type { ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { BinGeometryError, generateBin, type BinGeometry } from '@/lib/bin-generator/generate';
import {
  binEnvelopeMm,
  DEFAULT_BIN_PARAMS,
  DESIGN_LIMITS,
  LABEL_TAB_STYLES,
  sanitizeBinParams,
  type BinParams,
} from '@/lib/bin-generator/params';
import { loadManifold, toManifold } from '@/lib/bin-generator/testing';

let wasm: ManifoldToplevel;

beforeAll(async () => {
  wasm = await loadManifold();
});

/** Small deterministic PRNG (mulberry32) so failures reproduce. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Assert that a build is a single valid solid matching its envelope. */
function expectValid(params: BinParams, g: BinGeometry): void {
  const label = JSON.stringify(params);
  const p = sanitizeBinParams(params);
  const env = binEnvelopeMm(p);
  const solid = toManifold(wasm, g.print); // throws unless the mesh is a closed 2-manifold
  try {
    expect(solid.status(), label).toBe('NoError');
    const parts = solid.decompose();
    const count = parts.length;
    for (const part of parts) part.delete();
    expect(count, `${label}: connected parts`).toBe(1);
    // Every hole is blind, so the solid has no handles.
    expect(solid.genus(), `${label}: genus`).toBe(0);
    const volume = solid.volume();
    expect(volume, label).toBeGreaterThan(0);
    expect(volume, label).toBeLessThan(env.widthMm * env.depthMm * env.heightMm);
    expect(Math.abs(volume - g.volumeMm3) / volume, label).toBeLessThan(1e-4);
    const bb = solid.boundingBox();
    expect(bb.max[0] - bb.min[0], `${label}: width`).toBeCloseTo(env.widthMm, 2);
    expect(bb.max[1] - bb.min[1], `${label}: depth`).toBeCloseTo(env.depthMm, 2);
    expect(bb.min[2], `${label}: bottom`).toBeCloseTo(0, 3);
    expect(bb.max[2], `${label}: top`).toBeCloseTo(env.heightMm, 2);
    expect(bb.min[0] + bb.max[0], `${label}: centred in x`).toBeCloseTo(0, 3);
    expect(bb.min[1] + bb.max[1], `${label}: centred in y`).toBeCloseTo(0, 3);
    expect(g.triangleCount).toBe(g.print.indices.length / 3);
  } finally {
    solid.delete();
  }

  // Preview mesh: valid indices and unit normals.
  const { preview } = g;
  const nVerts = preview.positions.length / 3;
  let maxIndex = 0;
  for (const i of preview.indices) maxIndex = Math.max(maxIndex, i);
  expect(maxIndex, label).toBeLessThan(nVerts);
  expect(preview.normals?.length, label).toBe(preview.positions.length);
  const n = preview.normals!;
  for (let i = 0; i < n.length; i += 3) {
    const len = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!);
    if (Math.abs(len - 1) > 1e-3) throw new Error(`${label}: normal ${i / 3} has length ${len}`);
  }
}

describe('generateBin property test', () => {
  it('builds a valid part for many random small bins', { timeout: 240_000 }, () => {
    const next = rng(0x6f1d);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!;
    const range = (lo: number, hi: number) => Math.round((lo + next() * (hi - lo)) * 100) / 100;
    let built = 0;
    for (let i = 0; i < 260; i++) {
      const magnetHoles = next() < 0.4;
      const params: BinParams = {
        ...DEFAULT_BIN_PARAMS,
        gridX: pick([1, 2, 3]),
        gridY: pick([1, 2, 3]),
        heightUnits: pick([2, 3, 4, 5, 6, 7, 8]),
        stackingLip: next() < 0.6,
        solid: next() < 0.12,
        compartmentsX: pick([1, 2, 3, 4]),
        compartmentsY: pick([1, 2, 3, 4]),
        wallMm: pick([DESIGN_LIMITS.minWallMm, 0.95, range(0.8, 3), DESIGN_LIMITS.maxWallMm]),
        dividerMm: pick([DESIGN_LIMITS.minDividerMm, 1.2, range(0.8, 4)]),
        dividerDropMm: pick([0, 0, 3, range(0, 60)]),
        scoop: pick([0, 0.6, 1]),
        labelTab: pick(LABEL_TAB_STYLES),
        labelTabDepthMm: pick([6, 12, 24, range(6, 24)]),
        magnetHoles,
        screwHoles: next() < 0.4,
        holePlacement: pick(['all', 'corners'] as const),
        magnetHoleDiameterMm: magnetHoles ? pick([6.5, range(5.6, 8.5)]) : 6.5,
        magnetHoleDepthMm: magnetHoles ? pick([2.4, range(1.2, 4)]) : 2.4,
        quality: 'draft',
      };
      expectValid(params, generateBin(wasm, params));
      built++;
    }
    expect(built).toBe(260);
  });

  it('builds every label style, scoop and lip combination', { timeout: 120_000 }, () => {
    for (const labelTab of LABEL_TAB_STYLES) {
      for (const scoop of [0, 0.6, 1]) {
        for (const stackingLip of [false, true]) {
          for (const [compartmentsX, compartmentsY] of [
            [1, 1],
            [3, 2],
          ] as const) {
            const params: BinParams = {
              ...DEFAULT_BIN_PARAMS,
              gridX: 2,
              gridY: 1,
              heightUnits: 3,
              labelTab,
              scoop,
              stackingLip,
              compartmentsX,
              compartmentsY,
              quality: 'draft',
            };
            expectValid(params, generateBin(wasm, params));
          }
        }
      }
    }
  });
});

describe('edge cases', () => {
  const build = (patch: Partial<BinParams>) => {
    const params: BinParams = { ...DEFAULT_BIN_PARAMS, quality: 'draft', ...patch };
    const g = generateBin(wasm, params);
    expectValid(params, g);
    return g;
  };

  it('lowers dividers in every direction, with label shelves on each row', () => {
    for (const dividerDropMm of [1, 10, 25, 60]) {
      build({ gridX: 2, gridY: 2, compartmentsX: 3, compartmentsY: 3, dividerDropMm });
      build({ gridX: 1, gridY: 2, heightUnits: 2, compartmentsY: 4, dividerDropMm, scoop: 1 });
    }
  });

  it('fits many compartments in a 1×1 bin, and refuses ones too narrow to use', () => {
    build({ gridX: 1, gridY: 1, compartmentsX: 4, compartmentsY: 4, scoop: 1 });
    build({ gridX: 1, gridY: 1, compartmentsX: 8, compartmentsY: 1, dividerMm: 0.8 });
    expect(() =>
      generateBin(wasm, { ...DEFAULT_BIN_PARAMS, gridX: 1, compartmentsX: 12, dividerMm: 4 }),
    ).toThrow(BinGeometryError);
  });

  it('clamps a label shelf deeper than its compartment', () => {
    build({ gridX: 1, gridY: 1, compartmentsY: 4, labelTabDepthMm: 24, labelTab: 'full' });
    build({ gridX: 1, gridY: 3, compartmentsY: 2, labelTabDepthMm: 24, heightUnits: 8 });
  });

  it('combines the scoop with a label shelf in short, shallow compartments', () => {
    build({ gridX: 1, gridY: 1, heightUnits: 2, compartmentsY: 3, scoop: 1, labelTab: 'full' });
    build({ gridX: 2, gridY: 1, heightUnits: 2, stackingLip: false, scoop: 1, labelTab: 'center' });
  });

  it('cuts holes in solid blocks', () => {
    for (const holePlacement of ['all', 'corners'] as const) {
      build({ solid: true, magnetHoles: true, screwHoles: true, holePlacement, gridX: 2 });
    }
  });

  it('builds the thinnest and thickest walls and dividers', () => {
    for (const wallMm of [0.8, 2.6, 3]) {
      for (const stackingLip of [false, true]) {
        build({ wallMm, stackingLip, heightUnits: 2, compartmentsX: 2, dividerMm: 4 });
        build({ wallMm, stackingLip, compartmentsX: 3, dividerMm: 0.8, labelTab: 'full' });
      }
    }
  });

  it('builds the largest magnet pockets with screw holes', () => {
    build({
      gridX: 2,
      gridY: 2,
      magnetHoles: true,
      screwHoles: true,
      magnetHoleDiameterMm: 8.5,
      magnetHoleDepthMm: 4,
    });
  });

  it('builds every quality', () => {
    for (const quality of ['draft', 'normal', 'fine'] as const) {
      build({ quality, magnetHoles: true, screwHoles: true, compartmentsX: 2, scoop: 1 });
    }
  });

  it('builds the extremes of the size range', { timeout: 60_000 }, () => {
    build({ gridX: 20, gridY: 1, heightUnits: 2, compartmentsX: 12 });
    build({ gridX: 1, gridY: 1, heightUnits: 24, labelTab: 'full', scoop: 1 });
  });
});
