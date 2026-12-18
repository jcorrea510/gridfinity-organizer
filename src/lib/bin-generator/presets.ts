import type { BinParams } from '@/lib/bin-generator/params';

/** Quick starting points in the bin designer. */
export interface DesignPreset {
  label: string;
  hint: string;
  params: Partial<BinParams>;
}

export const DESIGN_PRESETS: readonly DesignPreset[] = [
  {
    label: 'Small parts',
    hint: '1×1, 3U, scoop and label',
    params: { gridX: 1, gridY: 1, heightUnits: 3, compartmentsX: 1, compartmentsY: 1 },
  },
  {
    label: 'Screw sorter',
    hint: '2×1, 3U, 3 compartments',
    params: { gridX: 2, gridY: 1, heightUnits: 3, compartmentsX: 3, compartmentsY: 1 },
  },
  {
    label: 'Tool tray',
    hint: '2×4, 3U, no scoop',
    params: { gridX: 2, gridY: 4, heightUnits: 3, scoop: 0, labelTab: 'none' },
  },
  {
    label: 'Deep bin',
    hint: '2×2, 6U, magnets',
    params: { gridX: 2, gridY: 2, heightUnits: 6, magnetHoles: true },
  },
  {
    label: 'Grid of cups',
    hint: '3×3, 4U, 3×3 compartments',
    params: { gridX: 3, gridY: 3, heightUnits: 4, compartmentsX: 3, compartmentsY: 3 },
  },
  {
    label: 'Spacer',
    hint: '1×1 solid block',
    params: { gridX: 1, gridY: 1, heightUnits: 3, solid: true, stackingLip: false },
  },
];
