/**
 * Constructors for domain objects. Every new layout/bin is created here so
 * defaults live in one place.
 */
import {
  DEFAULT_BASEPLATE_STYLE,
  DEFAULT_BIN_HEIGHT_UNITS,
  DEFAULT_LAYOUT_SIZE,
  LIMITS,
} from '@/config/gridfinity';
import type { Bin, GridSize, Layout, LayoutSettings } from '@/types/layout';
import { createId } from '@/lib/utils/id';

export const DEFAULT_LAYOUT_SETTINGS: LayoutSettings = {
  allowOverlap: false,
  snapToGrid: true,
  baseplateStyle: DEFAULT_BASEPLATE_STYLE,
  drawer: null,
};

export function nowIso(): string {
  return new Date().toISOString();
}

export function createBin(partial: Partial<Bin> = {}): Bin {
  return {
    id: partial.id ?? createId('bin_'),
    x: partial.x ?? 0,
    y: partial.y ?? 0,
    w: partial.w ?? 1,
    d: partial.d ?? 1,
    h: partial.h ?? DEFAULT_BIN_HEIGHT_UNITS,
    rotation: partial.rotation ?? 0,
    stackingLip: partial.stackingLip ?? true,
    name: partial.name ?? '',
    contents: partial.contents ?? '',
    category: partial.category ?? '',
    notes: partial.notes ?? '',
    tags: partial.tags ? [...partial.tags] : [],
    color: partial.color ?? 'neutral',
    ...(partial.designId ? { designId: partial.designId } : {}),
  };
}

export function createLayout(
  name: string,
  options: {
    grid?: GridSize;
    bins?: Bin[];
    settings?: Partial<LayoutSettings>;
    description?: string;
  } = {},
): Layout {
  const now = nowIso();
  return {
    id: createId('layout_'),
    name: normalizeName(name) || 'Untitled layout',
    description: options.description ?? '',
    grid: options.grid ? { ...options.grid } : { ...DEFAULT_LAYOUT_SIZE },
    bins: options.bins ?? [],
    settings: { ...DEFAULT_LAYOUT_SETTINGS, ...options.settings },
    createdAt: now,
    updatedAt: now,
  };
}

/** Deep-copy a layout with fresh ids for the layout and every bin. */
export function cloneLayout(layout: Layout, name: string): Layout {
  const now = nowIso();
  return {
    ...layout,
    id: createId('layout_'),
    name,
    grid: { ...layout.grid },
    settings: {
      ...layout.settings,
      drawer: layout.settings.drawer ? { ...layout.settings.drawer } : null,
    },
    bins: layout.bins.map((b) => ({ ...b, id: createId('bin_'), tags: [...b.tags] })),
    createdAt: now,
    updatedAt: now,
  };
}

/** Copy bins with fresh ids (for duplicate / paste). */
export function cloneBins(bins: readonly Bin[]): Bin[] {
  return bins.map((b) => ({ ...b, id: createId('bin_'), tags: [...b.tags] }));
}

/** Trim, collapse whitespace and cap the length of a user-supplied name. */
export function normalizeName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, LIMITS.maxNameLength);
}

/** Case-insensitive name comparison used for duplicate-name detection. */
export function namesEqual(a: string, b: string): boolean {
  return normalizeName(a).toLocaleLowerCase() === normalizeName(b).toLocaleLowerCase();
}

/**
 * Make `base` unique among `existing` names by appending " 2", " 3", …
 * (or "(copy)", "(copy 2)" when `style` is "copy").
 */
export function uniqueName(
  base: string,
  existing: readonly string[],
  style: 'number' | 'copy' = 'number',
): string {
  const clean = normalizeName(base) || 'Untitled layout';
  const taken = new Set(existing.map((n) => normalizeName(n).toLocaleLowerCase()));
  const candidate = (i: number) => {
    if (style === 'copy') return i === 1 ? `${clean} (copy)` : `${clean} (copy ${i})`;
    return `${clean} ${i}`;
  };
  if (style === 'number' && !taken.has(clean.toLocaleLowerCase())) return clean;
  for (let i = style === 'copy' ? 1 : 2; i < 10_000; i++) {
    const c = candidate(i);
    if (!taken.has(c.toLocaleLowerCase())) return c;
  }
  return `${clean} ${createId().slice(0, 6)}`;
}

/** Human-friendly default label for a bin without a name. */
export function binDisplayName(bin: Pick<Bin, 'name' | 'w' | 'd'>): string {
  return bin.name.trim() || `${bin.w}×${bin.d} bin`;
}
