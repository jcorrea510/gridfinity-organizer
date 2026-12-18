/**
 * Serialisation to and from the export file format.
 */
import {
  APP_NAME,
  APP_VERSION,
  currentSpecInfo,
  type ExportFileV1,
  FILE_FORMAT,
  MAX_IMPORT_BYTES,
  SCHEMA_VERSION,
} from '@/lib/persistence/schema';
import { parseDesignList } from '@/lib/persistence/designs';
import { isRecord, parseLayout, type ValidationIssue } from '@/lib/persistence/validate';
import type { BinDesign } from '@/types/design';
import type { Layout } from '@/types/layout';

export function buildExportFile(
  layouts: readonly Layout[],
  now = new Date(),
  designs: readonly BinDesign[] = [],
): ExportFileV1 {
  return {
    format: FILE_FORMAT,
    version: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    app: { name: APP_NAME, version: APP_VERSION },
    spec: currentSpecInfo(),
    layouts: layouts.map((l) => structuredCloneSafe(l)),
    ...(designs.length > 0 ? { designs: designs.map((d) => structuredCloneSafe(d)) } : {}),
  };
}

export function serializeLayouts(
  layouts: readonly Layout[],
  now = new Date(),
  designs: readonly BinDesign[] = [],
): string {
  return JSON.stringify(buildExportFile(layouts, now, designs), null, 2);
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export interface ImportResult {
  /** Layouts that passed validation (possibly with repairs). */
  layouts: Layout[];
  /**
   * Everything that was repaired or skipped: layouts (`layouts[i]…`) first,
   * then saved bins (`designs[i]`). Problems with saved bins are always
   * warnings: they never stop the layouts from importing.
   */
  issues: ValidationIssue[];
  /** Saved bin designs found in the file (export files only). Invalid entries are skipped. */
  designs: BinDesign[];
  /** Set when the file could not be read at all. */
  fatal: string | null;
}

function fatal(message: string): ImportResult {
  return { layouts: [], issues: [], designs: [], fatal: message };
}

/**
 * Parse import text. Accepts:
 *  - a full export file (`{ format, version, layouts: [...] }`)
 *  - a single layout object
 *  - an array of layout objects
 *  - `{ layout: {...} }`
 * Never throws.
 */
export function parseImportText(text: string): ImportResult {
  if (typeof text !== 'string' || text.trim() === '') return fatal('The file is empty.');
  if (text.length > MAX_IMPORT_BYTES) {
    return fatal(`The file is larger than ${Math.round(MAX_IMPORT_BYTES / 1024 / 1024)} MB.`);
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return fatal(`The file is not valid JSON (${detail}).`);
  }
  return parseImportData(data);
}

export function parseImportData(data: unknown): ImportResult {
  let rawLayouts: unknown[];
  let pathPrefix = 'layouts';

  if (Array.isArray(data)) {
    rawLayouts = data;
  } else if (isRecord(data)) {
    if ('format' in data && data.format !== FILE_FORMAT) {
      return fatal(`Unrecognised file format “${String(data.format)}”.`);
    }
    if ('version' in data) {
      const v = data.version;
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) {
        return fatal('The file has an invalid version number.');
      }
      if (v > SCHEMA_VERSION) {
        return fatal(
          `This file uses format version ${v}, but this app supports up to version ${SCHEMA_VERSION}. Please update the app.`,
        );
      }
    }
    if (Array.isArray(data.layouts)) {
      rawLayouts = data.layouts;
    } else if (isRecord(data.layout)) {
      rawLayouts = [data.layout];
      pathPrefix = 'layout';
    } else if ('bins' in data || 'grid' in data) {
      rawLayouts = [data];
      pathPrefix = 'layout';
    } else {
      return fatal('No layouts were found in this file.');
    }
  } else {
    return fatal('This file does not contain Gridfinity layouts.');
  }

  if (rawLayouts.length === 0) return fatal('The file contains no layouts.');

  const parsedDesigns = isRecord(data) ? parseDesignList(data.designs) : null;
  const designs = parsedDesigns?.designs ?? [];

  const layouts: Layout[] = [];
  const issues: ValidationIssue[] = [];
  rawLayouts.forEach((raw, i) => {
    const path =
      rawLayouts.length === 1 && pathPrefix === 'layout' ? 'layout' : `${pathPrefix}[${i}]`;
    const result = parseLayout(raw, path);
    issues.push(...result.issues);
    if (result.layout) layouts.push(result.layout);
  });
  if (parsedDesigns) issues.push(...parsedDesigns.issues);

  if (layouts.length === 0) {
    return { layouts, issues, designs, fatal: 'None of the layouts in this file could be read.' };
  }
  return { layouts, issues, designs, fatal: null };
}

/** File name for an export, e.g. `my-workshop.gridfinity.json`. */
export function exportFileName(label: string, now = new Date()): string {
  const slug =
    label
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'layouts';
  const date = now.toISOString().slice(0, 10);
  return `${slug}-${date}.gridfinity.json`;
}
