import { describe, expect, it } from 'vitest';
import { DEFAULT_BIN_PARAMS } from '@/lib/bin-generator/params';
import { describeBinForScreenReader } from '@/features/designer/binDescription';

describe('describeBinForScreenReader', () => {
  it('describes the default bin', () => {
    expect(describeBinForScreenReader(DEFAULT_BIN_PARAMS)).toBe(
      '2 by 2 bin, 6U with a stacking lip: 83.5 mm wide, 83.5 mm deep and 46.4 mm tall. ' +
        'One compartment with a finger scoop at the front and a label shelf across the back.',
    );
  });

  it('describes compartments and holes', () => {
    const text = describeBinForScreenReader({
      ...DEFAULT_BIN_PARAMS,
      gridX: 3,
      compartmentsX: 3,
      compartmentsY: 2,
      scoop: 0,
      labelTab: 'none',
      stackingLip: false,
      magnetHoles: true,
      screwHoles: true,
      holePlacement: 'corners',
    });
    expect(text).toContain('3 by 2 bin, 6U: 125.5 mm wide');
    expect(text).toContain('6 compartments, 3 across and 2 front to back.');
    expect(text).toContain('Magnet and screw holes in the outer corners.');
  });

  it('describes a solid block', () => {
    expect(
      describeBinForScreenReader({ ...DEFAULT_BIN_PARAMS, gridX: 1, gridY: 1, solid: true }),
    ).toMatch(/^Solid 1 by 1 spacer block, 6U: 41\.5 mm wide/);
  });
});
