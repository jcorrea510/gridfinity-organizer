/**
 * Measurement display: turns exact values from `dimensions.ts` into strings.
 *
 * Components never format lengths themselves — they call these helpers so the
 * user's measurement preferences (grid units / physical / both, mm / inches)
 * apply consistently everywhere.
 */
import { binOuterMm, gridSpanMm, heightUnitsToMm, binHeightMm } from '@/lib/gridfinity/dimensions';

/** What to show: Gridfinity units, physical lengths, or both. */
export type MeasurementMode = 'units' | 'mm' | 'both';

/** Physical length unit used when showing physical lengths. */
export type LengthUnit = 'mm' | 'in';

export interface MeasurementPrefs {
  mode: MeasurementMode;
  lengthUnit: LengthUnit;
}

export const DEFAULT_MEASUREMENT_PREFS: MeasurementPrefs = { mode: 'both', lengthUnit: 'mm' };

export const MM_PER_INCH = 25.4;

export function mmToInches(mm: number): number {
  return mm / MM_PER_INCH;
}

export function inchesToMm(inches: number): number {
  return inches * MM_PER_INCH;
}

/** Convert millimetres into the requested length unit. */
export function convertLength(mm: number, unit: LengthUnit): number {
  return unit === 'in' ? mmToInches(mm) : mm;
}

/** Convert a value in the requested unit back to millimetres. */
export function toMm(value: number, unit: LengthUnit): number {
  return unit === 'in' ? inchesToMm(value) : value;
}

/**
 * Format a number with at most `maxDecimals` decimals, trimming trailing zeros.
 * `formatNumber(83.5)` → "83.5", `formatNumber(84)` → "84".
 */
export function formatNumber(value: number, maxDecimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  const factor = 10 ** maxDecimals;
  const rounded = Math.round(value * factor) / factor;
  // Avoid "-0".
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return normalized.toFixed(maxDecimals).replace(/\.?0+$/, '');
}

/** "83.5 mm" or "3.29 in". */
export function formatLength(mm: number, unit: LengthUnit = 'mm'): string {
  return unit === 'in' ? `${formatNumber(mmToInches(mm), 2)} in` : `${formatNumber(mm, 2)} mm`;
}

/** Bare number in the requested unit, for compact displays: "83.5" / "3.29". */
export function formatLengthValue(mm: number, unit: LengthUnit = 'mm'): string {
  return formatNumber(convertLength(mm, unit), 2);
}

export function unitSuffix(unit: LengthUnit): string {
  return unit === 'in' ? 'in' : 'mm';
}

/** "2U" — a horizontal grid unit count. */
export function formatGridUnits(units: number): string {
  return `${formatNumber(units, 2)}U`;
}

/** "3U" — height units. Kept separate for clarity even though the notation matches. */
export function formatHeightUnits(heightUnits: number): string {
  return `${formatNumber(heightUnits, 2)}U`;
}

/** "2 × 3" — a footprint in grid units. */
export function formatFootprintUnits(w: number, d: number): string {
  return `${formatNumber(w)} × ${formatNumber(d)}`;
}

/** "83.5 × 125.5 mm" — a footprint in physical units. */
export function formatFootprintLength(
  widthMm: number,
  depthMm: number,
  unit: LengthUnit = 'mm',
): string {
  return `${formatLengthValue(widthMm, unit)} × ${formatLengthValue(depthMm, unit)} ${unitSuffix(unit)}`;
}

/** Combine a unit label and a physical label according to the display mode. */
export function combine(unitsLabel: string, physicalLabel: string, mode: MeasurementMode): string {
  switch (mode) {
    case 'units':
      return unitsLabel;
    case 'mm':
      return physicalLabel;
    case 'both':
      return `${unitsLabel} · ${physicalLabel}`;
  }
}

/** A bin extent along one axis, e.g. "2U · 83.5 mm". */
export function describeBinExtent(units: number, prefs: MeasurementPrefs): string {
  return combine(
    formatGridUnits(units),
    formatLength(binOuterMm(units), prefs.lengthUnit),
    prefs.mode,
  );
}

/** A grid (baseplate) extent along one axis, e.g. "10U · 420 mm". */
export function describeGridExtent(units: number, prefs: MeasurementPrefs): string {
  return combine(
    formatGridUnits(units),
    formatLength(gridSpanMm(units), prefs.lengthUnit),
    prefs.mode,
  );
}

/** A bin footprint, e.g. "2 × 3 · 83.5 × 125.5 mm". */
export function describeBinFootprint(w: number, d: number, prefs: MeasurementPrefs): string {
  return combine(
    formatFootprintUnits(w, d),
    formatFootprintLength(binOuterMm(w), binOuterMm(d), prefs.lengthUnit),
    prefs.mode,
  );
}

/** A grid footprint, e.g. "10 × 8 · 420 × 336 mm". */
export function describeGridFootprint(cols: number, rows: number, prefs: MeasurementPrefs): string {
  return combine(
    formatFootprintUnits(cols, rows),
    formatFootprintLength(gridSpanMm(cols), gridSpanMm(rows), prefs.lengthUnit),
    prefs.mode,
  );
}

/** A bin height, e.g. "3U · 21 mm" (lip excluded) or "3U · 25.4 mm" with lip. */
export function describeBinHeight(
  h: number,
  stackingLip: boolean,
  prefs: MeasurementPrefs,
): string {
  return combine(
    formatHeightUnits(h),
    formatLength(binHeightMm(h, stackingLip), prefs.lengthUnit),
    prefs.mode,
  );
}

/** A nominal height in height units, e.g. "6U · 42 mm". */
export function describeHeightUnits(h: number, prefs: MeasurementPrefs): string {
  return combine(
    formatHeightUnits(h),
    formatLength(heightUnitsToMm(h), prefs.lengthUnit),
    prefs.mode,
  );
}

/** Percentage with one decimal place at most: "62.5%". */
export function formatPercent(ratio: number): string {
  if (!Number.isFinite(ratio)) return '0%';
  return `${formatNumber(ratio * 100, 1)}%`;
}
