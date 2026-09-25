import { describe, expect, it } from 'vitest';
import { GRIDFINITY_SPEC } from '@/config/gridfinity';
import {
  baseplateHeightMm,
  baseplateSizeMm,
  binHeightMm,
  binModelSize,
  binOffsetMm,
  binOuterMm,
  binPhysicalSize,
  drawerFit,
  gridSpanMm,
  heightUnitsToMm,
  maxHeightUnitsForMm,
  maxUnitsForMm,
  mmToGridUnits,
  seatedBinTopMm,
} from '@/lib/gridfinity/dimensions';

describe('Gridfinity specification constants', () => {
  it('uses the published 42 mm pitch and 7 mm height unit', () => {
    expect(GRIDFINITY_SPEC.gridPitchMm).toBe(42);
    expect(GRIDFINITY_SPEC.heightUnitMm).toBe(7);
  });

  it('has internally consistent derived values', () => {
    expect(GRIDFINITY_SPEC.binGapMm).toBe(GRIDFINITY_SPEC.binClearancePerSideMm * 2);
    const base = GRIDFINITY_SPEC.baseProfile;
    expect(base.bottomChamferMm + base.verticalMm + base.topChamferMm).toBeCloseTo(
      base.heightMm,
      10,
    );
    const plate = GRIDFINITY_SPEC.baseplateProfile;
    expect(plate.bottomChamferMm + plate.verticalMm + plate.topChamferMm).toBeCloseTo(
      plate.heightMm,
      10,
    );
    const lip = GRIDFINITY_SPEC.stackingLip;
    expect(lip.bottomChamferMm + lip.verticalMm + lip.topChamferMm).toBeCloseTo(lip.heightMm, 10);
    const hw = GRIDFINITY_SPEC.hardware;
    expect(GRIDFINITY_SPEC.gridPitchMm - hw.holeInsetFromEdgeMm * 2).toBe(hw.holeSpacingMm);
  });
});

describe('horizontal dimensions', () => {
  it('converts grid units to baseplate span', () => {
    expect(gridSpanMm(1)).toBe(42);
    expect(gridSpanMm(10)).toBe(420);
    expect(gridSpanMm(0)).toBe(0);
    expect(mmToGridUnits(84)).toBe(2);
  });

  it('computes bin outer size as 42n − 0.5 (gap is constant, not per unit)', () => {
    expect(binOuterMm(1)).toBe(41.5);
    expect(binOuterMm(2)).toBe(83.5);
    expect(binOuterMm(3)).toBe(125.5);
    expect(binOuterMm(6)).toBe(251.5);
    expect(binOuterMm(0)).toBe(0);
    // Not simply n × 41.5
    expect(binOuterMm(2)).not.toBe(2 * 41.5);
  });

  it('describes a 2 × 3 bin exactly', () => {
    const size = binPhysicalSize({ w: 2, d: 3, h: 3, stackingLip: true });
    expect(size).toEqual({ widthMm: 83.5, depthMm: 125.5, heightMm: 21, totalHeightMm: 25.4 });
  });

  it('offsets bin faces by the 0.25 mm clearance', () => {
    expect(binOffsetMm({ x: 0, y: 0 })).toEqual({ xMm: 0.25, yMm: 0.25 });
    expect(binOffsetMm({ x: 4, y: 6 })).toEqual({ xMm: 168.25, yMm: 252.25 });
  });

  it('computes baseplate footprint', () => {
    expect(baseplateSizeMm({ cols: 10, rows: 8 })).toEqual({ widthMm: 420, depthMm: 336 });
  });

  it('derives model size from rotation', () => {
    expect(binModelSize({ w: 3, d: 2, rotation: 0 })).toEqual({ w: 3, d: 2 });
    expect(binModelSize({ w: 3, d: 2, rotation: 90 })).toEqual({ w: 2, d: 3 });
    expect(binModelSize({ w: 3, d: 2, rotation: 180 })).toEqual({ w: 3, d: 2 });
    expect(binModelSize({ w: 3, d: 2, rotation: 270 })).toEqual({ w: 2, d: 3 });
  });
});

describe('vertical dimensions', () => {
  it('converts height units to mm (base included, lip excluded)', () => {
    expect(heightUnitsToMm(1)).toBe(7);
    expect(heightUnitsToMm(3)).toBe(21);
    expect(heightUnitsToMm(6)).toBe(42);
  });

  it('adds 4.4 mm for the stacking lip without floating-point noise', () => {
    expect(binHeightMm(3, false)).toBe(21);
    expect(binHeightMm(3, true)).toBe(25.4);
    expect(binHeightMm(7, true)).toBe(53.4);
  });

  it('computes baseplate heights per style', () => {
    expect(baseplateHeightMm('thin')).toBe(5);
    expect(baseplateHeightMm('weighted')).toBe(11.4);
    expect(baseplateHeightMm('screw-together')).toBe(11.75);
    expect(baseplateHeightMm('none')).toBe(0);
  });

  it('computes the seated top of a bin', () => {
    expect(seatedBinTopMm({ h: 3, stackingLip: true }, 'thin')).toBe(25.4);
    expect(seatedBinTopMm({ h: 3, stackingLip: false }, 'weighted')).toBe(27.4);
    expect(seatedBinTopMm({ h: 6, stackingLip: true }, 'none')).toBe(46.4);
  });

  it('finds the tallest bin for a given clearance', () => {
    // 60 mm drawer, thin baseplate, lip: (60 − 4.4) / 7 = 7.94 → 7U
    expect(maxHeightUnitsForMm(60, 'thin', true)).toBe(7);
    expect(maxHeightUnitsForMm(60, 'weighted', true)).toBe(7);
    expect(maxHeightUnitsForMm(60, 'weighted', false)).toBe(7);
    expect(maxHeightUnitsForMm(3, 'thin', true)).toBe(0);
  });
});

describe('drawer fit', () => {
  it('computes whole units that fit', () => {
    expect(maxUnitsForMm(420)).toBe(10);
    expect(maxUnitsForMm(419.9)).toBe(9);
    expect(maxUnitsForMm(0)).toBe(0);
    expect(maxUnitsForMm(Number.NaN)).toBe(0);
  });

  it('reports spare space and fit', () => {
    const fit = drawerFit(
      { widthMm: 430, depthMm: 300, heightMm: 60 },
      { cols: 10, rows: 7 },
      25.4,
    );
    expect(fit).toEqual({
      maxCols: 10,
      maxRows: 7,
      fits: true,
      spareWidthMm: 10,
      spareDepthMm: 6,
      spareHeightMm: 34.6,
    });
  });

  it('detects overflow and unknown height', () => {
    const fit = drawerFit({ widthMm: 400, depthMm: 300, heightMm: 0 }, { cols: 10, rows: 7 }, 25.4);
    expect(fit.fits).toBe(false);
    expect(fit.spareWidthMm).toBe(-20);
    expect(fit.spareHeightMm).toBeNull();
  });
});
