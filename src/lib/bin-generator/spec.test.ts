// @vitest-environment node
/**
 * Checks the generated geometry against the Gridfinity specification
 * (https://gridfinity.xyz/specification/, as implemented by Gridfinity Rebuilt
 * OpenSCAD `src/core/standard.scad`) by measuring slices of the print mesh.
 */
import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GRIDFINITY_SPEC as SPEC } from '@/config/gridfinity';
import { GEOMETRY, generateBin } from '@/lib/bin-generator/generate';
import { DEFAULT_BIN_PARAMS, type BinParams } from '@/lib/bin-generator/params';
import {
  cornerRadius,
  inscribedRadius,
  loadManifold,
  overhangs,
  sideProfileAt,
  sliceAt,
  toManifold,
  type Loop,
} from '@/lib/bin-generator/testing';

let wasm: ManifoldToplevel;
const built: Manifold[] = [];

beforeAll(async () => {
  wasm = await loadManifold();
});
afterAll(() => {
  for (const m of built) m.delete();
});

/** A plain open bin: no label shelf or scoop unless asked, fine quality. */
const PLAIN: BinParams = {
  ...DEFAULT_BIN_PARAMS,
  gridX: 1,
  gridY: 1,
  heightUnits: 3,
  labelTab: 'none',
  scoop: 0,
  quality: 'fine',
};

function bin(patch: Partial<BinParams> = {}) {
  const params = { ...PLAIN, ...patch };
  const geometry = generateBin(wasm, params);
  const solid = toManifold(wasm, geometry.print);
  built.push(solid);
  return { params, geometry, solid };
}

/** Holes in a slice: every loop but the outer boundary. */
const holesIn = (loops: Loop[]) => loops.filter((l) => l.area < 0);
const outerOf = (loops: Loop[]) => loops.find((l) => l.area > 0)!;

const base = SPEC.baseProfile;
const lipSpec = SPEC.stackingLip;
const CELL = SPEC.gridPitchMm - SPEC.binGapMm; // 41.5

/** Expected inset of the foot from the 41.5 mm outline at height z (0.8 / 1.8 / 2.15 mm). */
function footInset(z: number): number {
  const top = base.bottomChamferMm + base.topChamferMm; // 2.95
  if (z <= base.bottomChamferMm) return top - z;
  if (z <= base.bottomChamferMm + base.verticalMm) return base.topChamferMm;
  return Math.max(0, base.heightMm - z);
}

describe('base (feet)', () => {
  it('follows the 0.8 / 1.8 / 2.15 mm 45° profile, 41.5 mm across at the top', () => {
    const { solid } = bin();
    for (const z of [0.001, 0.2, 0.4, 0.799, 1, 1.7, 2.599, 2.8, 3.5, 4.2, 4.74]) {
      const loops = sliceAt(solid, z);
      expect(loops).toHaveLength(1);
      expect(loops[0]!.width, `width at z=${z}`).toBeCloseTo(CELL - 2 * footInset(z), 2);
      expect(loops[0]!.depth, `depth at z=${z}`).toBeCloseTo(CELL - 2 * footInset(z), 2);
    }
    expect(base.bottomChamferMm + base.verticalMm + base.topChamferMm).toBeCloseTo(4.75, 6);
  });

  it('keeps the corner radius a true offset of 3.75 mm (0.8 mm at the bottom)', () => {
    const { solid } = bin();
    expect(cornerRadius(sliceAt(solid, 0.001)[0]!)).toBeCloseTo(0.8, 1);
    expect(cornerRadius(sliceAt(solid, 1.7)[0]!)).toBeCloseTo(3.75 - 2.15, 1);
    expect(cornerRadius(sliceAt(solid, 5)[0]!)).toBeCloseTo(SPEC.binCornerRadiusMm, 2);
    expect(cornerRadius(sliceAt(solid, 15)[0]!)).toBeCloseTo(SPEC.binCornerRadiusMm, 2);
  });

  it('puts one foot on every 42 mm cell and bridges them above 4.75 mm', () => {
    const { solid } = bin({ gridX: 3, gridY: 2 });
    const feet = sliceAt(solid, 2);
    expect(feet).toHaveLength(6);
    const xs = [...new Set(feet.map((f) => Math.round(f.centre[0] * 1000) / 1000))].sort(
      (a, b) => a - b,
    );
    const ys = [...new Set(feet.map((f) => Math.round(f.centre[1] * 1000) / 1000))].sort(
      (a, b) => a - b,
    );
    expect(xs).toEqual([-42, 0, 42]);
    expect(ys).toEqual([-21, 21]);
    for (const f of feet) expect(f.width).toBeCloseTo(CELL - 2 * base.topChamferMm, 2);
    const bridge = sliceAt(solid, base.heightMm + 0.01);
    expect(bridge).toHaveLength(1);
    expect(bridge[0]!.width).toBeCloseTo(3 * 42 - 0.5, 2);
    expect(bridge[0]!.depth).toBeCloseTo(2 * 42 - 0.5, 2);
  });

  it('puts the compartment floor on top of the 7 mm base', () => {
    const { solid } = bin({ magnetHoles: true, screwHoles: true });
    expect(holesIn(sliceAt(solid, SPEC.baseHeightMm - 0.01))).toHaveLength(0);
    expect(holesIn(sliceAt(solid, SPEC.baseHeightMm + 0.01))).toHaveLength(1);
  });
});

describe('walls', () => {
  it('is 41.5 mm per cell minus 0.5 mm, 7 mm per height unit', () => {
    for (const [gx, gy, h] of [
      [1, 1, 2],
      [2, 3, 6],
      [4, 1, 9],
    ] as const) {
      const { geometry: g } = bin({ gridX: gx, gridY: gy, heightUnits: h, stackingLip: false });
      expect(g.bounds.max[0] - g.bounds.min[0]).toBeCloseTo(42 * gx - 0.5, 3);
      expect(g.bounds.max[1] - g.bounds.min[1]).toBeCloseTo(42 * gy - 0.5, 3);
      expect(g.bounds.min[2]).toBeCloseTo(0, 4);
      expect(g.bounds.max[2]).toBeCloseTo(7 * h, 3);
    }
  });

  it('has walls of the chosen thickness with a matching inner radius', () => {
    for (const wall of [0.8, 0.95, 2, 3]) {
      const { solid } = bin({ wallMm: wall, stackingLip: false });
      const loops = sliceAt(solid, 14);
      const inner = holesIn(loops)[0]!;
      expect(outerOf(loops).width).toBeCloseTo(CELL, 3);
      expect(inner.width).toBeCloseTo(CELL - 2 * wall, 3);
      expect(cornerRadius(inner)).toBeCloseTo(SPEC.binCornerRadiusMm - wall, 1);
    }
  });
});

describe('stacking lip', () => {
  const wallTop = 21; // 3U
  /** Expected inset of the lip cavity from the outline at height z (default 0.95 mm wall). */
  function lipInset(z: number, wall = 0.95): number {
    const d = lipSpec.bottomChamferMm + lipSpec.topChamferMm; // 2.6
    const top = wallTop + lipSpec.heightMm;
    if (z >= top - lipSpec.topChamferMm) return top - z; // upper 45°
    if (z >= wallTop + lipSpec.bottomChamferMm) return lipSpec.topChamferMm; // vertical
    if (z >= wallTop) return d - (z - wallTop); // lower 45°
    const land = wallTop - GEOMETRY.lipSupportHeightMm;
    if (z >= land) return d; // vertical land under the inner edge
    return Math.max(wall, d - (land - z)); // 45° support back to the wall
  }

  it('has the 0.7 / 1.8 / 1.9 mm profile and adds exactly 4.4 mm', () => {
    const { solid, geometry } = bin();
    expect(geometry.bounds.max[2]).toBeCloseTo(wallTop + 4.4, 3);
    expect(lipSpec.bottomChamferMm + lipSpec.verticalMm + lipSpec.topChamferMm).toBeCloseTo(4.4, 6);
    for (const z of [
      17, 18.5, 19, 19.5, 19.9, 20.5, 21.01, 21.35, 21.69, 22, 23.4, 24, 25, 25.35,
    ]) {
      const loops = sliceAt(solid, z);
      expect(outerOf(loops).width, `outside at z=${z}`).toBeCloseTo(CELL, 3);
      expect(holesIn(loops)[0]!.width, `opening at z=${z}`).toBeCloseTo(CELL - 2 * lipInset(z), 2);
    }
  });

  it('meets the outer wall at the very top, so it does not hold a stacked bin up', () => {
    const { solid } = bin();
    const loops = sliceAt(solid, wallTop + 4.4 - 0.005);
    expect(holesIn(loops)[0]!.width).toBeGreaterThan(CELL - 0.05);
  });

  it('seats a bin stacked on top on its 45° faces, centred', () => {
    for (const [gx, gy] of [
      [1, 1],
      [2, 2],
      [3, 1],
    ] as const) {
      const lower = bin({ gridX: gx, gridY: gy, labelTab: 'full', scoop: 0.6 }).solid;
      const upper = bin({ gridX: gx, gridY: gy, heightUnits: 2 }).solid;
      // The foot's 2.15 mm chamfer meets the lip's 1.9 mm chamfer when the
      // foot's underside is 0.35 mm below the top of the lower bin's walls.
      const seat = wallTop - (base.heightMm - lipSpec.heightMm);
      const overlap = (dz: number, dx = 0) => {
        const moved = upper.translate([dx, 0, dz]);
        const both = lower.intersect(moved);
        const v = both.volume();
        both.delete();
        moved.delete();
        return v;
      };
      expect(overlap(seat + 0.02), `${gx}x${gy} clears when seated`).toBeLessThan(1e-3);
      expect(overlap(seat - 0.1), `${gx}x${gy} cannot sink lower`).toBeGreaterThan(1);
      expect(overlap(seat + 0.02, 0.3), `${gx}x${gy} is located sideways`).toBeGreaterThan(0.1);
    }
  });

  it('keeps a printable ledge when the wall is thicker than the lip', () => {
    const { solid } = bin({ wallMm: 3 });
    expect(holesIn(sliceAt(solid, wallTop - 0.5))[0]!.width).toBeCloseTo(CELL - 6, 3);
    expect(holesIn(sliceAt(solid, wallTop + 0.01))[0]!.width).toBeCloseTo(CELL - 5.18, 2);
  });
});

describe('magnet and screw holes', () => {
  const at13 = (loops: Loop[]) =>
    holesIn(loops)
      .map((h) => h.centre.map((c) => Math.round(c * 100) / 100))
      .sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);

  it('sinks 6.5 × 2.4 mm magnet pockets 13 mm from the cell centre on both axes', () => {
    const { solid } = bin({ magnetHoles: true });
    const loops = sliceAt(solid, 1.2);
    expect(at13(loops)).toEqual([
      [-13, -13],
      [-13, 13],
      [13, -13],
      [13, 13],
    ]);
    for (const h of holesIn(loops)) {
      // The faceted hole's flats sit on the nominal radius, so it is never undersize.
      const r = inscribedRadius(h, h.centre);
      expect(r).toBeGreaterThanOrEqual(3.25 - 1e-3);
      expect(r).toBeLessThan(3.25 + 0.01);
    }
    expect(holesIn(sliceAt(solid, 2.39))).toHaveLength(4);
    expect(holesIn(sliceAt(solid, 2.41))).toHaveLength(0);
  });

  it('drills 3 mm screw holes 6 mm deep', () => {
    const { solid } = bin({ screwHoles: true });
    const loops = sliceAt(solid, 3);
    expect(at13(loops)).toHaveLength(4);
    for (const h of holesIn(loops)) {
      expect(inscribedRadius(h, h.centre)).toBeGreaterThanOrEqual(1.5 - 1e-3);
      expect(inscribedRadius(h, h.centre)).toBeLessThan(1.5 + 0.01);
    }
    expect(holesIn(sliceAt(solid, 5.99))).toHaveLength(4);
    expect(holesIn(sliceAt(solid, 6.01))).toHaveLength(0);
  });

  it('bridges the screw hole over the magnet pocket with two 0.2 mm layers', () => {
    const { solid } = bin({ magnetHoles: true, screwHoles: true });
    const dims = (z: number) =>
      holesIn(sliceAt(solid, z)).map((h) => [h.width, h.depth].sort((a, b) => a - b));
    for (const [short, long] of dims(2.5)) {
      expect(short).toBeCloseTo(3, 1);
      expect(long).toBeCloseTo(6.5, 1);
    }
    for (const [short, long] of dims(2.7)) {
      expect(short).toBeCloseTo(3, 1);
      expect(long).toBeCloseTo(3, 1);
    }
    expect(dims(2.5)).toHaveLength(4);
    expect(dims(2.7)).toHaveLength(4);
    expect(dims(4)).toHaveLength(4);
    expect(dims(6.01)).toHaveLength(0);
  });

  it('honours a custom magnet size', () => {
    const { solid } = bin({ magnetHoles: true, magnetHoleDiameterMm: 6.2, magnetHoleDepthMm: 3 });
    const h = holesIn(sliceAt(solid, 2.9))[0]!;
    expect(inscribedRadius(h, h.centre)).toBeCloseTo(3.1, 2);
    expect(holesIn(sliceAt(solid, 3.01))).toHaveLength(0);
  });

  it('places holes under every cell, or only the outer corners', () => {
    expect(holesIn(sliceAt(bin({ gridX: 2, gridY: 2, magnetHoles: true }).solid, 1))).toHaveLength(
      16,
    );
    const corners = bin({ gridX: 2, gridY: 2, magnetHoles: true, holePlacement: 'corners' });
    expect(at13(sliceAt(corners.solid, 1))).toEqual([
      [-34, -34],
      [-34, 34],
      [34, -34],
      [34, 34],
    ]);
  });
});

describe('compartments, scoop and label shelf', () => {
  it('divides the interior evenly with dividers down to the floor', () => {
    const { solid } = bin({ gridX: 2, compartmentsX: 3, dividerMm: 1.2 });
    const cw = (83.5 - 2 * 0.95 - 2 * 1.2) / 3;
    for (const z of [7.01, 12]) {
      const pockets = holesIn(sliceAt(solid, z)).sort((a, b) => a.centre[0] - b.centre[0]);
      expect(pockets).toHaveLength(3);
      for (const p of pockets) expect(p.width).toBeCloseTo(cw, 2);
      expect(pockets[1]!.min[0] - pockets[0]!.max[0]).toBeCloseTo(1.2, 2);
    }
  });

  it('lowers the dividers, and the label shelves on them, by the drop', () => {
    const { solid, geometry } = bin({
      gridX: 2,
      gridY: 2,
      compartmentsX: 2,
      compartmentsY: 2,
      dividerDropMm: 6,
      labelTab: 'full',
    });
    const pocketTop = 21 - 1.2 - (2.6 - 0.95);
    expect(holesIn(sliceAt(solid, pocketTop - 3))).toHaveLength(1);
    expect(holesIn(sliceAt(solid, pocketTop - 6.5))).toHaveLength(4);
    expect(solid.decompose()).toHaveLength(1);
    expect(overhangs(geometry.print).filter((o) => o.z > 5)).toEqual([]);
  });

  it('blends the scoop into the floor and the front wall', () => {
    const { solid } = bin({ scoop: 1 });
    const floor = SPEC.baseHeightMm;
    const pocketTop = 21 - 1.2 - (2.6 - 0.95);
    const r = Math.min(pocketTop - floor, (CELL - 1.9) * 0.6, 30);
    const front = -CELL / 2 + 0.95; // inside face of the front wall
    const profile = sideProfileAt(solid, 0)[0]!;
    // Profile points are (y, z). Inside the scoop's square, every point lies on the arc.
    let onArc = 0;
    for (const [y, z] of profile.points) {
      if (y > front + 1e-3 && y < front + r - 1e-3 && z > floor + 1e-3 && z < floor + r - 1e-3) {
        // On the faceted arc: between the chord (72 facets) and the true circle.
        const d = Math.hypot(y - (front + r), z - (floor + r));
        expect(d).toBeLessThan(r + 1e-3);
        expect(d).toBeGreaterThan(r * Math.cos(Math.PI / 72) - 1e-3);
        onArc++;
      }
    }
    expect(onArc).toBeGreaterThan(8);
    // Tangent to the floor and to the wall: the arc ends on both.
    const has = (py: number, pz: number) =>
      profile.points.some(([y, z]) => Math.abs(y - py) < 1e-3 && Math.abs(z - pz) < 1e-3);
    expect(has(front + r, floor)).toBe(true);
    expect(has(front, floor + r)).toBe(true);
  });

  it('holds the label shelf up with a 45° support against the back wall', () => {
    const { solid, geometry } = bin({ heightUnits: 6, labelTab: 'full', labelTabDepthMm: 12 });
    const pocketTop = 42 - 1.2 - (2.6 - 0.95);
    const back = CELL / 2 - 0.95;
    const profile = sideProfileAt(solid, 0)[0]!;
    const has = (py: number, pz: number) =>
      profile.points.some(([y, z]) => Math.abs(y - py) < 1e-2 && Math.abs(z - pz) < 1e-2);
    const edge = GEOMETRY.labelTabEdgeMm;
    expect(has(back - 12, pocketTop)).toBe(true);
    expect(has(back - 12, pocketTop - edge)).toBe(true);
    expect(has(back, pocketTop - edge - 12)).toBe(true);
    expect(overhangs(geometry.print).filter((o) => o.z > 5)).toEqual([]);
  });

  it('sizes and places left, centre and right label shelves', () => {
    const inner = CELL - 1.9;
    const x0 = -inner / 2;
    for (const [labelTab, from, to] of [
      ['left', x0, x0 + 20],
      ['center', -10, 10],
      ['right', -x0 - 20, -x0],
      ['full', x0, -x0],
    ] as const) {
      const { solid } = bin({ heightUnits: 6, labelTab, labelTabDepthMm: 10 });
      const pocketTop = 42 - 1.2 - (2.6 - 0.95);
      const front = CELL / 2 - 0.95 - 10; // the shelf's front edge
      const pocket = holesIn(sliceAt(solid, pocketTop - 0.4))[0]!;
      const edge = pocket.points.filter(([, y]) => Math.abs(y - front) < 1e-3).map(([x]) => x);
      expect(Math.min(...edge), labelTab).toBeCloseTo(from, 2);
      expect(Math.max(...edge), labelTab).toBeCloseTo(to, 2);
    }
  });

  it('shortens the label shelf to what its support has room for', () => {
    const { solid } = bin({ labelTab: 'full', labelTabDepthMm: 24 });
    const pocketTop = 21 - 1.2 - (2.6 - 0.95);
    const depth = pocketTop - SPEC.baseHeightMm - GEOMETRY.labelTabEdgeMm - 1;
    const shelf = sliceAt(solid, pocketTop - 0.1);
    expect(holesIn(shelf)[0]!.depth).toBeCloseTo(CELL - 1.9 - depth, 2);
  });
});

describe('printability', () => {
  /** Heights where a downward face is a deliberate bridge or sits on the bed. */
  function allowedOverhang(z: number, p: BinParams): boolean {
    const near = (a: number) => Math.abs(z - a) < 1e-3;
    if (near(0) || near(base.heightMm)) return true; // bed; bridge between feet
    if (p.magnetHoles || p.screwHoles) {
      const mz = p.magnetHoleDepthMm;
      const layer = GEOMETRY.bridgeLayerMm;
      return [mz, mz + layer, mz + 2 * layer, GEOMETRY.screwDepthMm].some(near);
    }
    return false;
  }

  it('has no overhang steeper than 45° except bridges', () => {
    const cases: Partial<BinParams>[] = [
      { labelTab: 'full', scoop: 1 },
      { gridX: 2, gridY: 2, labelTab: 'center', compartmentsX: 2, compartmentsY: 3, scoop: 0.6 },
      { gridX: 2, labelTab: 'left', compartmentsX: 3, dividerDropMm: 8 },
      { gridX: 3, gridY: 1, labelTab: 'right', wallMm: 2, stackingLip: true },
      { gridX: 2, gridY: 2, magnetHoles: true, screwHoles: true, labelTab: 'full' },
      { heightUnits: 2, wallMm: 0.8, labelTab: 'full', scoop: 1 },
      { stackingLip: false, labelTab: 'full', heightUnits: 4 },
      { solid: true, magnetHoles: true },
    ];
    for (const patch of cases) {
      const { params, geometry } = bin({ ...patch, quality: 'normal' });
      const bad = overhangs(geometry.print).filter((o) => !allowedOverhang(o.z, params));
      expect(bad, JSON.stringify(patch)).toEqual([]);
    }
  });
});
