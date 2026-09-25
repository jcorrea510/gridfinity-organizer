import type { MeasurementMode } from '@/lib/gridfinity/measurement';

export const MEASUREMENT_MODE_OPTIONS = [
  { value: 'units', label: 'Units', title: 'Gridfinity units only' },
  { value: 'mm', label: 'Physical', title: 'Physical lengths only' },
  { value: 'both', label: 'Both', title: 'Grid units and physical lengths' },
] as const satisfies readonly { value: MeasurementMode; label: string; title: string }[];
