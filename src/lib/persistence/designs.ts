/**
 * Validation for saved bin designs (storage and imports). Never throws.
 */
import { LIMITS } from '@/config/gridfinity';
import { isBinColorId } from '@/config/palette';
import { sanitizeBinParams } from '@/lib/bin-generator/params';
import { isRecord, type ValidationIssue } from '@/lib/persistence/validate';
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

export interface ParseDesignsResult {
  designs: BinDesign[];
  /** One warning per entry that was skipped (never errors: designs are optional). */
  issues: ValidationIssue[];
}

/**
 * Parse a list of designs, dropping invalid entries, duplicate ids and
 * anything past `MAX_DESIGNS`, with a warning for each. `undefined`/`null`
 * (no designs at all, as in files from before saved bins existed) is not a
 * problem and gives no warning.
 */
export function parseDesignList(raw: unknown, path = 'designs'): ParseDesignsResult {
  const issues: ValidationIssue[] = [];
  if (raw === undefined || raw === null) return { designs: [], issues };
  if (!Array.isArray(raw)) {
    issues.push({ severity: 'warning', path, message: 'Saved bins must be a list; ignored.' });
    return { designs: [], issues };
  }
  const designs: BinDesign[] = [];
  const ids = new Set<string>();
  let limitReported = false;
  raw.forEach((item, i) => {
    const at = `${path}[${i}]`;
    if (designs.length >= MAX_DESIGNS) {
      if (!limitReported) {
        limitReported = true;
        issues.push({
          severity: 'warning',
          path: at,
          message: `Only ${MAX_DESIGNS} saved bins can be kept; the rest were skipped.`,
        });
      }
      return;
    }
    const d = parseDesign(item);
    if (!d) {
      issues.push({ severity: 'warning', path: at, message: 'Not a saved bin; skipped.' });
      return;
    }
    if (ids.has(d.id)) {
      issues.push({ severity: 'warning', path: at, message: 'Duplicate saved bin id; skipped.' });
      return;
    }
    ids.add(d.id);
    designs.push(d);
  });
  return { designs, issues };
}

/** Parse a list of designs, dropping invalid entries and duplicate ids. */
export function parseDesigns(raw: unknown): BinDesign[] {
  return parseDesignList(raw).designs;
}
