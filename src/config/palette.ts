import type { BinColorId } from '@/types/layout';

/**
 * Bin identification colours. Kept deliberately muted: colour is applied as a
 * thin label-tab accent and a faint tint, never as a full saturated fill. The
 * actual colour values live in CSS (`--bin-<id>`) so they adapt to light and
 * dark themes.
 */
export interface PaletteEntry {
  id: BinColorId;
  label: string;
}

export const BIN_PALETTE: readonly PaletteEntry[] = [
  { id: 'neutral', label: 'Neutral' },
  { id: 'slate', label: 'Slate' },
  { id: 'blue', label: 'Blue' },
  { id: 'teal', label: 'Teal' },
  { id: 'green', label: 'Green' },
  { id: 'amber', label: 'Amber' },
  { id: 'orange', label: 'Orange' },
  { id: 'red', label: 'Red' },
  { id: 'violet', label: 'Violet' },
  { id: 'pink', label: 'Pink' },
] as const;

export const BIN_COLOR_IDS: readonly BinColorId[] = BIN_PALETTE.map((p) => p.id);

export function isBinColorId(value: unknown): value is BinColorId {
  return typeof value === 'string' && (BIN_COLOR_IDS as readonly string[]).includes(value);
}

export function binColorVar(id: BinColorId): string {
  return `var(--bin-${id})`;
}
