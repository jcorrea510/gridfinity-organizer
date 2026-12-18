/**
 * The published JSON Schema (`public/schema/gridfinity-organizer.v1.schema.json`)
 * must accept what the app writes and stay in step with the app's limits.
 *
 * Ajv 6 implements draft-07, not 2020-12, so the `$schema` URI is removed
 * before compiling. The schema uses no keyword that differs between the two
 * drafts (`$defs` is resolved as a plain JSON pointer).
 */
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { LIMITS } from '@/config/gridfinity';
import { BIN_COLOR_IDS } from '@/config/palette';
import {
  DEFAULT_BIN_PARAMS,
  DESIGN_LIMITS,
  LABEL_TAB_STYLES,
  MESH_QUALITIES,
  sanitizeBinParams,
  type BinParams,
} from '@/lib/bin-generator/params';
import { createBin, createLayout } from '@/lib/layout/factory';
import { MAX_DESIGNS } from '@/lib/persistence/designs';
import { buildExportFile } from '@/lib/persistence/serialize';
import type { BinDesign } from '@/types/design';
import schemaJson from '../../../public/schema/gridfinity-organizer.v1.schema.json';

type JsonSchema = {
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
  maxItems?: number;
  maxLength?: number;
  default?: unknown;
  type?: string;
  required?: string[];
  properties?: Record<string, JsonSchema>;
  $ref?: string;
};

const schema = schemaJson as unknown as JsonSchema & {
  $defs: Record<string, JsonSchema>;
  properties: Record<string, JsonSchema>;
};

function compile() {
  const { $schema: _draft, ...rest } = schemaJson as Record<string, unknown>;
  const ajv = new Ajv({ allErrors: true, validateSchema: false });
  return ajv.compile(rest);
}

const validate = compile();

function errorsOf(data: unknown): string[] {
  return validate(data) ? [] : (validate.errors ?? []).map((e) => `${e.dataPath} ${e.message}`);
}

function design(params: Partial<BinParams> = {}, extra: Partial<BinDesign> = {}): BinDesign {
  return {
    id: 'design_test',
    name: 'Drill bits',
    notes: 'PETG',
    color: 'teal',
    params: sanitizeBinParams({ ...DEFAULT_BIN_PARAMS, ...params }),
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    ...extra,
  };
}

/** A real export file, as `exportLayouts` writes it, round-tripped through JSON. */
function exportFile(designs: BinDesign[]) {
  const layout = createLayout('Drawer', { grid: { cols: 6, rows: 4 } });
  layout.bins = [
    createBin({ x: 0, y: 0, w: 3, d: 2, h: 6, name: 'Drill bits', designId: designs[0]?.id }),
    createBin({ x: 3, y: 0, w: 1, d: 1, h: 1, stackingLip: false }),
  ];
  return JSON.parse(
    JSON.stringify(buildExportFile([layout], new Date('2026-12-18T12:00:00Z'), designs)),
  ) as Record<string, unknown> & { designs?: Record<string, unknown>[] };
}

describe('JSON schema', () => {
  it('accepts an export file with saved designs and design-linked bins', () => {
    const file = exportFile([
      design({ gridX: 3, compartmentsX: 4, magnetHoles: true, screwHoles: true }),
      design(
        { solid: true, stackingLip: false, labelTab: 'center', quality: 'fine' },
        { id: 'design_spacer', name: '', notes: '', color: 'neutral' },
      ),
    ]);
    expect(file.designs).toHaveLength(2);
    expect(errorsOf(file)).toEqual([]);
  });

  it('accepts files without designs, as older versions wrote them', () => {
    const file = exportFile([]);
    expect(file).not.toHaveProperty('designs');
    expect(errorsOf(file)).toEqual([]);
  });

  it('accepts every parameter at its limits', () => {
    const L = DESIGN_LIMITS;
    const low = design({
      gridX: L.minGrid,
      gridY: L.minGrid,
      heightUnits: L.minHeightUnits,
      compartmentsX: 1,
      compartmentsY: 1,
      wallMm: L.minWallMm,
      dividerMm: L.minDividerMm,
      dividerDropMm: 0,
      scoop: 0,
      labelTabDepthMm: L.minLabelTabDepthMm,
      magnetHoleDiameterMm: L.minMagnetDiameterMm,
      magnetHoleDepthMm: L.minMagnetDepthMm,
    });
    const high = design({
      gridX: L.maxGrid,
      gridY: L.maxGrid,
      heightUnits: L.maxHeightUnits,
      compartmentsX: L.maxCompartments,
      compartmentsY: L.maxCompartments,
      wallMm: L.maxWallMm,
      dividerMm: L.maxDividerMm,
      dividerDropMm: L.maxDividerDropMm,
      scoop: 1,
      labelTabDepthMm: L.maxLabelTabDepthMm,
      magnetHoleDiameterMm: L.maxMagnetDiameterMm,
      magnetHoleDepthMm: L.maxMagnetDepthMm,
    });
    expect(errorsOf(exportFile([low, { ...high, id: 'design_high' }]))).toEqual([]);
  });

  it('rejects designs the app would have to repair', () => {
    const bad = (patch: Record<string, unknown>) => {
      const file = exportFile([design()]);
      file.designs![0] = { ...file.designs![0], ...patch };
      return errorsOf(file);
    };
    const badParams = (patch: Record<string, unknown>) =>
      bad({ params: { ...DEFAULT_BIN_PARAMS, ...patch } });

    expect(badParams({ heightUnits: 1 })).not.toEqual([]);
    expect(badParams({ heightUnits: 1, solid: true })).toEqual([]);
    expect(badParams({ heightUnits: 0, solid: true })).not.toEqual([]);
    expect(badParams({ gridX: 2.5 })).not.toEqual([]);
    expect(badParams({ compartmentsY: 13 })).not.toEqual([]);
    expect(badParams({ wallMm: 0.5 })).not.toEqual([]);
    expect(badParams({ labelTab: 'diagonal' })).not.toEqual([]);
    expect(badParams({ holePlacement: 'edges' })).not.toEqual([]);
    expect(badParams({ quality: 'ultra' })).not.toEqual([]);
    expect(bad({ color: 'purple' })).not.toEqual([]);
    expect(bad({ params: undefined })).not.toEqual([]);
    expect(bad({ updatedAt: 'yesterday' })).not.toEqual([]);
  });

  it('rejects an invalid bin designId', () => {
    const file = exportFile([design()]) as { layouts: { bins: Record<string, unknown>[] }[] };
    file.layouts[0]!.bins[0]!.designId = '';
    expect(errorsOf(file)).not.toEqual([]);
    file.layouts[0]!.bins[0]!.designId = 'x'.repeat(101);
    expect(errorsOf(file)).not.toEqual([]);
  });

  it('keeps the original required fields, so older files stay valid', () => {
    expect(schema.required).toEqual(['format', 'version', 'layouts']);
    expect(schema.$defs.bin!.required).toEqual(['x', 'y', 'w', 'd', 'h']);
    expect(schema.$defs.design!.required).toEqual(['params']);
  });
});

describe('JSON schema matches the app', () => {
  const paramsSchema = schema.$defs.binParams!.properties!;

  it('lists every bin parameter with its default', () => {
    expect(Object.keys(paramsSchema).sort()).toEqual(Object.keys(DEFAULT_BIN_PARAMS).sort());
    for (const [key, value] of Object.entries(DEFAULT_BIN_PARAMS)) {
      expect(paramsSchema[key]!.default, key).toBe(value);
    }
  });

  it('uses the designer limits as ranges', () => {
    const L = DESIGN_LIMITS;
    const range = (key: keyof BinParams) => [
      paramsSchema[key]!.minimum,
      paramsSchema[key]!.maximum,
    ];
    expect(range('gridX')).toEqual([L.minGrid, L.maxGrid]);
    expect(range('gridY')).toEqual([L.minGrid, L.maxGrid]);
    expect(range('heightUnits')).toEqual([L.minSolidHeightUnits, L.maxHeightUnits]);
    expect(range('compartmentsX')).toEqual([1, L.maxCompartments]);
    expect(range('compartmentsY')).toEqual([1, L.maxCompartments]);
    expect(range('wallMm')).toEqual([L.minWallMm, L.maxWallMm]);
    expect(range('dividerMm')).toEqual([L.minDividerMm, L.maxDividerMm]);
    expect(range('dividerDropMm')).toEqual([0, L.maxDividerDropMm]);
    expect(range('scoop')).toEqual([0, 1]);
    expect(range('labelTabDepthMm')).toEqual([L.minLabelTabDepthMm, L.maxLabelTabDepthMm]);
    expect(range('magnetHoleDiameterMm')).toEqual([L.minMagnetDiameterMm, L.maxMagnetDiameterMm]);
    expect(range('magnetHoleDepthMm')).toEqual([L.minMagnetDepthMm, L.maxMagnetDepthMm]);
  });

  it('uses the app’s option lists and text limits', () => {
    expect(paramsSchema.labelTab!.enum).toEqual([...LABEL_TAB_STYLES]);
    expect(paramsSchema.quality!.enum).toEqual([...MESH_QUALITIES]);
    expect(paramsSchema.holePlacement!.enum).toEqual(['all', 'corners']);
    expect(schema.$defs.color!.enum).toEqual([...BIN_COLOR_IDS]);
    expect(schema.properties.designs!.maxItems).toBe(MAX_DESIGNS);
    const designProps = schema.$defs.design!.properties!;
    expect(designProps.name!.maxLength).toBe(LIMITS.maxNameLength);
    expect(designProps.notes!.maxLength).toBe(LIMITS.maxTextLength);
  });
});
