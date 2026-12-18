/**
 * Validation for saved bin designs (storage and imports). Never throws.
 */
import { LIMITS } from '@/config/gridfinity';
import { isBinColorId } from '@/config/palette';
import { sanitizeBinParams } from '@/lib/bin-generator/params';
import { isRecord } from '@/lib/persistence/validate';
import { createId } from '@/lib/utils/id';
import type { BinDesign } from '@/types/design';

export const MAX_DESIGNS = 500;

function text(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

function iso(v: unknown, fallback: string): string {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v))
    ? new Date(v).toISOString()
    : fallback;
}

export function parseDesign(raw: unknown): BinDesign | null {
  if (!isRecord(raw) || !isRecord(raw.params)) return null;
  const now = new Date().toISOString();
  const id =
    typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 100) : createId('design_');
  const createdAt = iso(raw.createdAt, now);
  return {
    id,
    name: text(raw.name, LIMITS.maxNameLength).trim(),
    notes: text(raw.notes, LIMITS.maxTextLength),
    color: isBinColorId(raw.color) ? raw.color : 'neutral',
    params: sanitizeBinParams(raw.params),
    createdAt,
    updatedAt: iso(raw.updatedAt, createdAt),
  };
}

/** Parse a list of designs, dropping invalid entries and duplicate ids. */
export function parseDesigns(raw: unknown): BinDesign[] {
  if (!Array.isArray(raw)) return [];
  const out: BinDesign[] = [];
  const ids = new Set<string>();
  for (const item of raw) {
    const d = parseDesign(item);
    if (!d || ids.has(d.id)) continue;
    ids.add(d.id);
    out.push(d);
    if (out.length >= MAX_DESIGNS) break;
  }
  return out;
}
