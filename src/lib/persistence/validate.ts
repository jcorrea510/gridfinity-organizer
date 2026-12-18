/**
 * Defensive validation of untrusted layout data (imports and local storage).
 *
 * `parseLayout` never throws. It accepts anything, repairs what it safely can
 * (clamping sizes, filling defaults, regenerating duplicate ids, growing the
 * grid to contain bins) and reports every repair as a warning. Data that
 * cannot be interpreted at all is reported as an error and rejected.
 */
import {
  type BaseplateStyleId,
  BASEPLATE_STYLES,
  DEFAULT_LAYOUT_SIZE,
  LIMITS,
} from '@/config/gridfinity';
import { isBinColorId } from '@/config/palette';
import { DEFAULT_LAYOUT_SETTINGS, normalizeName, nowIso } from '@/lib/layout/factory';
import { normalizeTags } from '@/lib/layout/operations';
import { normalizeRotation } from '@/lib/geometry/rect';
import { createId } from '@/lib/utils/id';
import type { Bin, DrawerDimensions, Layout, LayoutSettings } from '@/types/layout';

export type IssueSeverity = 'error' | 'warning';

export interface ValidationIssue {
  severity: IssueSeverity;
  /** Where the problem is, e.g. `layouts[0].bins[3].w`. */
  path: string;
  message: string;
}

export interface ParseLayoutResult {
  layout: Layout | null;
  issues: ValidationIssue[];
}

type UnknownRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

class IssueCollector {
  readonly issues: ValidationIssue[] = [];
  warn(path: string, message: string) {
    this.issues.push({ severity: 'warning', path, message });
  }
  error(path: string, message: string) {
    this.issues.push({ severity: 'error', path, message });
  }
}

function readString(
  obj: UnknownRecord,
  key: string,
  path: string,
  issues: IssueCollector,
  maxLength: number,
  fallback = '',
): string {
  const v = obj[key];
  if (v === undefined || v === null) return fallback;
  if (typeof v !== 'string') {
    if (typeof v === 'number' || typeof v === 'boolean') return String(v).slice(0, maxLength);
    issues.warn(`${path}.${key}`, `Expected text; ignored.`);
    return fallback;
  }
  if (v.length > maxLength) {
    issues.warn(`${path}.${key}`, `Text longer than ${maxLength} characters was truncated.`);
    return v.slice(0, maxLength);
  }
  return v;
}

/** Read an integer; returns null when missing or not numeric. */
function readInt(obj: UnknownRecord, key: string): number | null {
  const v = obj[key];
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

function readIntInRange(
  obj: UnknownRecord,
  key: string,
  path: string,
  issues: IssueCollector,
  min: number,
  max: number,
  fallback: number,
  label: string,
): number {
  const n = readInt(obj, key);
  if (n === null) {
    issues.warn(`${path}.${key}`, `Missing or invalid ${label}; using ${fallback}.`);
    return fallback;
  }
  let out = n;
  if (!Number.isInteger(out)) {
    out = Math.round(out);
    issues.warn(`${path}.${key}`, `${label} must be a whole number; rounded to ${out}.`);
  }
  if (out < min || out > max) {
    const clamped = Math.min(max, Math.max(min, out));
    issues.warn(
      `${path}.${key}`,
      `${label} ${out} is out of range (${min}–${max}); using ${clamped}.`,
    );
    out = clamped;
  }
  return out;
}

function readIso(obj: UnknownRecord, key: string): string {
  const v = obj[key];
  if (typeof v === 'string' && !Number.isNaN(Date.parse(v))) return new Date(v).toISOString();
  return nowIso();
}

function parseBin(
  raw: unknown,
  path: string,
  issues: IssueCollector,
  usedIds: Set<string>,
): Bin | null {
  if (!isRecord(raw)) {
    issues.warn(path, 'Not a bin object; skipped.');
    return null;
  }
  const x0 = readInt(raw, 'x');
  const y0 = readInt(raw, 'y');
  if (x0 === null || y0 === null) {
    issues.warn(path, 'Bin has no valid position; skipped.');
    return null;
  }
  const w = readIntInRange(
    raw,
    'w',
    path,
    issues,
    LIMITS.minBinUnits,
    LIMITS.maxBinUnits,
    1,
    'Width',
  );
  const d = readIntInRange(
    raw,
    'd',
    path,
    issues,
    LIMITS.minBinUnits,
    LIMITS.maxBinUnits,
    1,
    'Depth',
  );
  const h = readIntInRange(
    raw,
    'h',
    path,
    issues,
    LIMITS.minBinHeightUnits,
    LIMITS.maxBinHeightUnits,
    3,
    'Height',
  );
  let x = Math.round(x0);
  let y = Math.round(y0);
  if (x < 0 || y < 0) {
    issues.warn(path, 'Negative position moved to the grid edge.');
    x = Math.max(0, x);
    y = Math.max(0, y);
  }
  if (x > LIMITS.maxLayoutUnits - w || y > LIMITS.maxLayoutUnits - d) {
    issues.warn(path, `Position beyond the maximum layout size; skipped.`);
    return null;
  }

  let id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 100) : '';
  if (!id || usedIds.has(id)) {
    if (id) issues.warn(`${path}.id`, 'Duplicate bin id replaced.');
    id = createId('bin_');
  }
  usedIds.add(id);

  const rotationRaw = readInt(raw, 'rotation');
  const rotation = normalizeRotation(rotationRaw ?? 0);
  if (rotationRaw !== null && rotationRaw !== rotation) {
    issues.warn(`${path}.rotation`, `Rotation normalised to ${rotation}°.`);
  }

  const tagsRaw = raw.tags;
  let tags: string[] = [];
  if (Array.isArray(tagsRaw)) {
    tags = normalizeTags(tagsRaw.filter((t): t is string => typeof t === 'string'));
  } else if (typeof tagsRaw === 'string') {
    tags = normalizeTags(tagsRaw.split(','));
  } else if (tagsRaw !== undefined && tagsRaw !== null) {
    issues.warn(`${path}.tags`, 'Tags must be a list of text; ignored.');
  }

  let color = raw.color;
  if (color !== undefined && !isBinColorId(color)) {
    issues.warn(`${path}.color`, `Unknown colour “${String(color)}”; using neutral.`);
    color = 'neutral';
  }

  return {
    id,
    x,
    y,
    w,
    d,
    h,
    rotation,
    stackingLip: typeof raw.stackingLip === 'boolean' ? raw.stackingLip : true,
    name: readString(raw, 'name', path, issues, LIMITS.maxNameLength),
    contents: readString(raw, 'contents', path, issues, LIMITS.maxTextLength),
    category: normalizeName(readString(raw, 'category', path, issues, LIMITS.maxNameLength)),
    notes: readString(raw, 'notes', path, issues, LIMITS.maxTextLength),
    tags,
    color: isBinColorId(color) ? color : 'neutral',
    ...(typeof raw.designId === 'string' && raw.designId.trim()
      ? { designId: raw.designId.trim().slice(0, 100) }
      : {}),
  };
}

function parseDrawer(raw: unknown, path: string, issues: IssueCollector): DrawerDimensions | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) {
    issues.warn(path, 'Invalid drawer dimensions ignored.');
    return null;
  }
  const num = (k: string) => {
    const v = raw[k];
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100_000 ? v : null;
  };
  const widthMm = num('widthMm');
  const depthMm = num('depthMm');
  if (widthMm === null || depthMm === null || widthMm === 0 || depthMm === 0) {
    issues.warn(path, 'Drawer dimensions incomplete; ignored.');
    return null;
  }
  return { widthMm, depthMm, heightMm: num('heightMm') ?? 0 };
}

function parseSettings(raw: unknown, path: string, issues: IssueCollector): LayoutSettings {
  if (raw === undefined || raw === null) return { ...DEFAULT_LAYOUT_SETTINGS };
  if (!isRecord(raw)) {
    issues.warn(path, 'Invalid settings; defaults used.');
    return { ...DEFAULT_LAYOUT_SETTINGS };
  }
  const bool = (k: keyof LayoutSettings, fallback: boolean) =>
    typeof raw[k] === 'boolean' ? (raw[k] as boolean) : fallback;
  const styleIds = BASEPLATE_STYLES.map((s) => s.id) as string[];
  let baseplateStyle = DEFAULT_LAYOUT_SETTINGS.baseplateStyle;
  if (typeof raw.baseplateStyle === 'string') {
    if (styleIds.includes(raw.baseplateStyle))
      baseplateStyle = raw.baseplateStyle as BaseplateStyleId;
    else issues.warn(`${path}.baseplateStyle`, `Unknown baseplate style; using thin.`);
  }
  return {
    allowOverlap: bool('allowOverlap', DEFAULT_LAYOUT_SETTINGS.allowOverlap),
    snapToGrid: bool('snapToGrid', DEFAULT_LAYOUT_SETTINGS.snapToGrid),
    baseplateStyle,
    drawer: parseDrawer(raw.drawer, `${path}.drawer`, issues),
  };
}

/**
 * Validate and normalise one layout. Returns `layout: null` with an error
 * issue when the input is not a layout at all.
 */
export function parseLayout(raw: unknown, path = 'layout'): ParseLayoutResult {
  const issues = new IssueCollector();
  if (!isRecord(raw)) {
    issues.error(path, 'Not a layout object.');
    return { layout: null, issues: issues.issues };
  }
  if (!('bins' in raw) && !('grid' in raw)) {
    issues.error(path, 'This object has neither a grid nor bins, so it is not a layout.');
    return { layout: null, issues: issues.issues };
  }

  const id =
    typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 100) : createId('layout_');
  let name = normalizeName(readString(raw, 'name', path, issues, LIMITS.maxNameLength));
  if (!name) {
    name = 'Imported layout';
    issues.warn(`${path}.name`, 'Missing name; using “Imported layout”.');
  }

  // Bins
  const usedIds = new Set<string>();
  let bins: Bin[] = [];
  if (Array.isArray(raw.bins)) {
    let list = raw.bins;
    if (list.length > LIMITS.maxBinsPerLayout) {
      issues.warn(`${path}.bins`, `Only the first ${LIMITS.maxBinsPerLayout} bins were kept.`);
      list = list.slice(0, LIMITS.maxBinsPerLayout);
    }
    list.forEach((b, i) => {
      const bin = parseBin(b, `${path}.bins[${i}]`, issues, usedIds);
      if (bin) bins.push(bin);
    });
  } else if (raw.bins !== undefined) {
    issues.warn(`${path}.bins`, 'Bins must be a list; none imported.');
  }

  // Grid
  const needCols = bins.reduce((m, b) => Math.max(m, b.x + b.w), 0);
  const needRows = bins.reduce((m, b) => Math.max(m, b.y + b.d), 0);
  let cols: number;
  let rows: number;
  if (isRecord(raw.grid)) {
    cols = readIntInRange(
      raw.grid,
      'cols',
      `${path}.grid`,
      issues,
      LIMITS.minLayoutUnits,
      LIMITS.maxLayoutUnits,
      DEFAULT_LAYOUT_SIZE.cols,
      'Grid width',
    );
    rows = readIntInRange(
      raw.grid,
      'rows',
      `${path}.grid`,
      issues,
      LIMITS.minLayoutUnits,
      LIMITS.maxLayoutUnits,
      DEFAULT_LAYOUT_SIZE.rows,
      'Grid depth',
    );
  } else {
    cols = Math.max(needCols, bins.length ? 1 : DEFAULT_LAYOUT_SIZE.cols);
    rows = Math.max(needRows, bins.length ? 1 : DEFAULT_LAYOUT_SIZE.rows);
    issues.warn(`${path}.grid`, `Missing grid size; using ${cols}×${rows}.`);
  }
  if (needCols > cols || needRows > rows) {
    const nextCols = Math.min(LIMITS.maxLayoutUnits, Math.max(cols, needCols));
    const nextRows = Math.min(LIMITS.maxLayoutUnits, Math.max(rows, needRows));
    issues.warn(
      `${path}.grid`,
      `Grid enlarged from ${cols}×${rows} to ${nextCols}×${nextRows} to contain every bin.`,
    );
    cols = nextCols;
    rows = nextRows;
    bins = bins.filter((b) => b.x + b.w <= cols && b.y + b.d <= rows);
  }

  const layout: Layout = {
    id,
    name,
    description: readString(raw, 'description', path, issues, LIMITS.maxTextLength),
    grid: { cols, rows },
    bins,
    settings: parseSettings(raw.settings, `${path}.settings`, issues),
    createdAt: readIso(raw, 'createdAt'),
    updatedAt: readIso(raw, 'updatedAt'),
  };
  return { layout, issues: issues.issues };
}
