/**
 * Export file format ("gridfinity-organizer", version 1).
 *
 * A documented JSON Schema for this format lives in
 * `public/schema/gridfinity-organizer.v1.schema.json` and `docs/data-format.md`.
 *
 * {
 *   "format": "gridfinity-organizer",
 *   "version": 1,
 *   "exportedAt": "2026-09-25T12:00:00.000Z",
 *   "app": { "name": "Gridfinity Organizer", "version": "1.0.0" },
 *   "spec": { "gridPitchMm": 42, "heightUnitMm": 7, "binGapMm": 0.5, "stackingLipMm": 4.4 },
 *   "layouts": [ Layout, … ],
 *   "designs": [ BinDesign, … ]   (optional: saved bin designs)
 * }
 *
 * Layout and Bin objects are exactly the in-app model (`src/types/layout.ts`):
 * all geometry is in integer Gridfinity units; millimetres are derived. The
 * `spec` block records the constants used for derived values so a file stays
 * interpretable even if the app's constants change.
 */
import { GRIDFINITY_SPEC } from '@/config/gridfinity';
import type { BinDesign } from '@/types/design';
import type { Layout } from '@/types/layout';

export const FILE_FORMAT = 'gridfinity-organizer';
export const SCHEMA_VERSION = 1;
export const APP_NAME = 'Gridfinity Organizer';
export const APP_VERSION = '1.0.0';

/** Maximum accepted import size. Guards against accidentally importing huge files. */
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

export interface ExportSpecInfo {
  gridPitchMm: number;
  heightUnitMm: number;
  binGapMm: number;
  stackingLipMm: number;
}

export interface ExportFileV1 {
  format: typeof FILE_FORMAT;
  version: typeof SCHEMA_VERSION;
  exportedAt: string;
  app: { name: string; version: string };
  spec: ExportSpecInfo;
  layouts: Layout[];
  /** Saved bin designs (optional). Bins refer to them by `designId`. */
  designs?: BinDesign[];
}

export function currentSpecInfo(): ExportSpecInfo {
  return {
    gridPitchMm: GRIDFINITY_SPEC.gridPitchMm,
    heightUnitMm: GRIDFINITY_SPEC.heightUnitMm,
    binGapMm: GRIDFINITY_SPEC.binGapMm,
    stackingLipMm: GRIDFINITY_SPEC.stackingLip.heightMm,
  };
}
