import { describe, expect, it } from 'vitest';
import {
  combine,
  convertLength,
  describeBinExtent,
  describeBinFootprint,
  describeBinHeight,
  describeGridFootprint,
  formatLength,
  formatNumber,
  formatPercent,
  inchesToMm,
  mmToInches,
  toMm,
} from '@/lib/gridfinity/measurement';

const mm = { mode: 'mm', lengthUnit: 'mm' } as const;
const units = { mode: 'units', lengthUnit: 'mm' } as const;
const both = { mode: 'both', lengthUnit: 'mm' } as const;

describe('number formatting', () => {
  it('trims trailing zeros and rounds', () => {
    expect(formatNumber(83.5)).toBe('83.5');
    expect(formatNumber(84)).toBe('84');
    expect(formatNumber(25.400000000000002)).toBe('25.4');
    expect(formatNumber(1.005, 1)).toBe('1');
    expect(formatNumber(-0.001)).toBe('0');
    expect(formatNumber(Number.NaN)).toBe('—');
  });

  it('formats percentages', () => {
    expect(formatPercent(0.625)).toBe('62.5%');
    expect(formatPercent(1)).toBe('100%');
    expect(formatPercent(Number.NaN)).toBe('0%');
  });
});

describe('unit conversion', () => {
  it('converts between mm and inches', () => {
    expect(mmToInches(25.4)).toBe(1);
    expect(inchesToMm(2)).toBe(50.8);
    expect(convertLength(42, 'mm')).toBe(42);
    expect(convertLength(50.8, 'in')).toBe(2);
    expect(toMm(1, 'in')).toBe(25.4);
    expect(toMm(10, 'mm')).toBe(10);
  });

  it('formats lengths in either unit', () => {
    expect(formatLength(83.5)).toBe('83.5 mm');
    expect(formatLength(42, 'in')).toBe('1.65 in');
  });
});

describe('measurement modes', () => {
  it('combines labels per mode', () => {
    expect(combine('2U', '83.5 mm', 'units')).toBe('2U');
    expect(combine('2U', '83.5 mm', 'mm')).toBe('83.5 mm');
    expect(combine('2U', '83.5 mm', 'both')).toBe('2U · 83.5 mm');
  });

  it('describes bins and grids', () => {
    expect(describeBinExtent(2, both)).toBe('2U · 83.5 mm');
    expect(describeBinFootprint(2, 3, units)).toBe('2 × 3');
    expect(describeBinFootprint(2, 3, mm)).toBe('83.5 × 125.5 mm');
    expect(describeBinFootprint(2, 3, both)).toBe('2 × 3 · 83.5 × 125.5 mm');
    expect(describeGridFootprint(10, 8, both)).toBe('10 × 8 · 420 × 336 mm');
    expect(describeBinHeight(3, true, both)).toBe('3U · 25.4 mm');
    expect(describeBinHeight(3, false, mm)).toBe('21 mm');
    expect(describeGridFootprint(10, 8, { mode: 'mm', lengthUnit: 'in' })).toBe('16.54 × 13.23 in');
  });
});
