import { describe, expect, it } from 'vitest';
import {
  binEnvelopeMm,
  binFileName,
  binParamsKey,
  DEFAULT_BIN_PARAMS,
  describeBinParams,
  printerFits,
  sameBinParams,
  sanitizeBinParams,
} from '@/lib/bin-generator/params';

describe('sanitizeBinParams', () => {
  it('allows 1U only for solid blocks', () => {
    expect(sanitizeBinParams({ heightUnits: 1, solid: true }).heightUnits).toBe(1);
    expect(sanitizeBinParams({ heightUnits: 1, solid: false }).heightUnits).toBe(2);
  });

  it('fills defaults for missing or broken input', () => {
    expect(sanitizeBinParams(null)).toEqual(DEFAULT_BIN_PARAMS);
    expect(sanitizeBinParams({ gridX: 'abc', labelTab: 'huge', scoop: NaN })).toEqual(
      DEFAULT_BIN_PARAMS,
    );
  });

  it('clamps and rounds values into range', () => {
    const p = sanitizeBinParams({
      gridX: 99,
      gridY: 0,
      heightUnits: 1,
      compartmentsX: 2.6,
      wallMm: 0.1,
      scoop: 3,
      magnetHoleDiameterMm: '6.53',
    });
    expect(p.gridX).toBe(20);
    expect(p.gridY).toBe(1);
    expect(p.heightUnits).toBe(2);
    expect(p.compartmentsX).toBe(3);
    expect(p.wallMm).toBe(0.8);
    expect(p.scoop).toBe(1);
    expect(p.magnetHoleDiameterMm).toBe(6.53);
  });
});

describe('derived information', () => {
  it('measures the envelope with and without the lip', () => {
    const p = { ...DEFAULT_BIN_PARAMS, gridX: 2, gridY: 3, heightUnits: 6 };
    expect(binEnvelopeMm(p)).toEqual({ widthMm: 83.5, depthMm: 125.5, heightMm: 46.4 });
    expect(binEnvelopeMm({ ...p, stackingLip: false }).heightMm).toBe(42);
    expect(binEnvelopeMm({ ...p, solid: true }).heightMm).toBe(42);
  });

  it('checks build plates, turning the bin when that helps', () => {
    const mini = (p: typeof DEFAULT_BIN_PARAMS) =>
      printerFits(p).find((f) => f.printer.id === 'a1-mini')!;
    expect(mini({ ...DEFAULT_BIN_PARAMS, gridX: 4, gridY: 4 }).fits).toBe(true);
    expect(mini({ ...DEFAULT_BIN_PARAMS, gridX: 5, gridY: 1 }).fits).toBe(false);
    const big = printerFits({ ...DEFAULT_BIN_PARAMS, gridX: 6, gridY: 2 }).find(
      (f) => f.printer.id === 'p-series',
    )!;
    expect(big).toMatchObject({ fits: true, rotated: false });
  });

  it('describes and keys parameter sets', () => {
    const p = { ...DEFAULT_BIN_PARAMS, compartmentsX: 3, magnetHoles: true };
    expect(describeBinParams(p)).toBe(
      '2×2 · 6U · lip · 3×1 compartments · scoop · label · magnets',
    );
    expect(sameBinParams(p, { ...p })).toBe(true);
    expect(binParamsKey(p)).not.toBe(binParamsKey(DEFAULT_BIN_PARAMS));
  });

  it('names print files', () => {
    expect(binFileName(DEFAULT_BIN_PARAMS, '', 'stl')).toBe('gridfinity-2x2x6u-lip.stl');
    expect(binFileName(DEFAULT_BIN_PARAMS, 'M3 Screws & Nuts', '3mf')).toBe(
      'm3-screws-nuts-2x2x6u.3mf',
    );
  });
});
