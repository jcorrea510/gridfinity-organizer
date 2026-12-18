/**
 * Export and import of layouts together with the saved bins they use.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITS } from '@/config/gridfinity';
import { DEFAULT_BIN_PARAMS } from '@/lib/bin-generator/params';
import { createBin, createLayout } from '@/lib/layout/factory';
import { MAX_DESIGNS } from '@/lib/persistence/designs';
import { parseImportData, parseImportText, serializeLayouts } from '@/lib/persistence/serialize';
import * as download from '@/lib/utils/download';
import { useDesignStore } from '@/state/designStore';
import {
  designsForExport,
  exportLayouts,
  exportPayload,
  exportText,
  importParsedFile,
} from '@/state/io';
import { useLayoutStore } from '@/state/layoutStore';
import { useToastStore } from '@/state/toastStore';
import type { BinDesign } from '@/types/design';
import type { Layout } from '@/types/layout';

const designs = () => useDesignStore.getState().designs;
const layoutStore = () => useLayoutStore.getState();
const toasts = () => useToastStore.getState().toasts;

function design(id: string, name: string, gridX = 2): BinDesign {
  return {
    id,
    name,
    notes: '',
    color: 'neutral',
    params: { ...DEFAULT_BIN_PARAMS, gridX },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function layoutWith(name: string, designIds: (string | undefined)[]): Layout {
  const l = createLayout(name, { grid: { cols: 8, rows: 8 } });
  l.bins = designIds.map((designId, i) => createBin({ x: i * 2, w: 2, d: 2, designId }));
  return l;
}

const binDesignIds = (l: Layout | undefined) => l?.bins.map((b) => b.designId);

const drawer = design('design_drawer', 'Drawer bin');
const tray = design('design_tray', 'Tray', 3);
const spare = design('design_spare', 'Spare', 4);

beforeEach(() => {
  localStorage.clear();
  useToastStore.setState({ toasts: [] });
  useDesignStore.setState({ designs: [drawer, tray, spare] });
  layoutStore().hydrate({
    layouts: [
      layoutWith('Workshop', ['design_drawer', undefined]),
      layoutWith('Garage', ['design_tray']),
    ],
    activeId: null,
  });
});

/** Wipe this "device": no layouts and no saved bins. */
function freshDevice() {
  useDesignStore.setState({ designs: [] });
  layoutStore().hydrate({ layouts: [], activeId: null });
}

describe('export', () => {
  it('carries only the designs a single layout uses', () => {
    const [workshop, garage] = layoutStore().order;
    expect(exportPayload([workshop!]).designs).toEqual([drawer]);
    expect(exportPayload([garage!]).designs).toEqual([tray]);
  });

  it('carries every saved bin in a full backup', () => {
    expect(exportPayload('all').designs).toEqual([drawer, tray, spare]);
    // Picking layouts one by one is not a backup, even if all are picked.
    expect(exportPayload([...layoutStore().order]).designs).toEqual([drawer, tray]);
    expect(designsForExport([], true, [spare])).toEqual([spare]);
  });

  it('puts the designs in the copied JSON too', () => {
    const file = JSON.parse(exportText([layoutStore().order[0]!])) as { designs: BinDesign[] };
    expect(file.designs.map((d) => d.id)).toEqual(['design_drawer']);
  });

  it('omits designs from files without any', () => {
    useDesignStore.setState({ designs: [] });
    expect(JSON.parse(exportText('all'))).not.toHaveProperty('designs');
  });

  it('downloads the file and mentions the saved bins', () => {
    const spy = vi.spyOn(download, 'downloadText').mockImplementation(() => {});
    exportLayouts('all');
    const [name, text] = spy.mock.calls[0]!;
    expect(name).toMatch(/^gridfinity-layouts-\d{4}-\d\d-\d\d\.gridfinity\.json$/);
    expect((JSON.parse(text) as { designs: unknown[] }).designs).toHaveLength(3);
    expect(toasts().at(-1)?.description).toMatch(/^With 3 saved bins\./);
    spy.mockRestore();
  });
});

describe('import', () => {
  it('round-trips layouts and designs to another device', () => {
    const text = exportText('all');
    freshDevice();
    const before = layoutStore().order.length;
    const out = importParsedFile(parseImportText(text));
    expect(out).toMatchObject({ requested: 2, designsAdded: 3, designsRejected: 0 });
    expect(designs()).toEqual([drawer, tray, spare]);
    expect(layoutStore().order).toHaveLength(before + 2);
    const [workshop, garage] = out.layoutIds.map((id) => layoutStore().layouts[id]);
    expect(binDesignIds(workshop)).toEqual(['design_drawer', undefined]);
    expect(binDesignIds(garage)).toEqual(['design_tray']);
    expect(toasts().at(-1)).toMatchObject({
      title: 'Imported 2 layouts',
      description: 'Also added 3 saved bins to My bins.',
    });
  });

  it('reuses designs that are already here under another id', () => {
    const text = serializeLayouts([layoutWith('Shared', ['design_elsewhere'])], new Date(), [
      { ...drawer, id: 'design_elsewhere' },
    ]);
    const out = importParsedFile(parseImportText(text));
    expect(out).toMatchObject({ designsAdded: 0, designsReused: 1 });
    expect(designs()).toHaveLength(3);
    expect(binDesignIds(layoutStore().layouts[out.layoutIds[0]!])).toEqual(['design_drawer']);
  });

  it('gives a clashing id with different content a new id and re-points its bins', () => {
    const other = { ...drawer, name: 'Not the same bin', params: { ...drawer.params, gridX: 5 } };
    const text = serializeLayouts([layoutWith('Clash', ['design_drawer'])], new Date(), [other]);
    const out = importParsedFile(parseImportText(text));
    expect(out.designsAdded).toBe(1);
    const added = designs().find((d) => d.name === 'Not the same bin')!;
    expect(added.id).not.toBe('design_drawer');
    expect(designs().find((d) => d.id === 'design_drawer')).toEqual(drawer);
    expect(binDesignIds(layoutStore().layouts[out.layoutIds[0]!])).toEqual([added.id]);
    // The existing layout still points at the original.
    expect(binDesignIds(layoutStore().layouts[layoutStore().order[0]!])).toEqual([
      'design_drawer',
      undefined,
    ]);
  });

  it('imports only the designs of the chosen layouts, plus unused ones', () => {
    const text = exportText('all');
    freshDevice();
    const out = importParsedFile(parseImportText(text), [1]);
    expect(out.layoutIds).toHaveLength(1);
    expect(
      designs()
        .map((d) => d.id)
        .sort(),
    ).toEqual(['design_spare', 'design_tray']);
  });

  it('imports files from before saved bins existed unchanged', () => {
    const old = {
      format: 'gridfinity-organizer',
      version: 1,
      exportedAt: '2026-09-25T12:00:00.000Z',
      app: { name: 'Gridfinity Organizer', version: '1.0.0' },
      layouts: [
        {
          id: 'layout_old',
          name: 'Old drawer',
          grid: { cols: 4, rows: 4 },
          bins: [{ id: 'bin_old', x: 1, y: 1, w: 2, d: 1, h: 3, name: 'Screws' }],
        },
      ],
    };
    const r = parseImportData(old);
    expect(r.fatal).toBeNull();
    expect(r.designs).toEqual([]);
    expect(r.issues.filter((i) => i.path.startsWith('designs'))).toEqual([]);
    expect(r.layouts[0]!.bins[0]).not.toHaveProperty('designId');
    const out = importParsedFile(r);
    expect(out.designsAdded).toBe(0);
    expect(designs()).toHaveLength(3);
    const bin = layoutStore().layouts[out.layoutIds[0]!]!.bins[0]!;
    expect(bin).toMatchObject({ id: 'bin_old', name: 'Screws', w: 2, d: 1 });
    expect(bin).not.toHaveProperty('designId');
  });

  it('skips malformed designs with a warning and still imports the layouts', () => {
    const file = JSON.parse(exportText([layoutStore().order[0]!])) as Record<string, unknown>;
    file.designs = [null, { name: 'no params' }, drawer, { ...drawer }, 'x'];
    const r = parseImportData(file);
    expect(r.fatal).toBeNull();
    expect(r.designs).toEqual([drawer]);
    const warnings = r.issues.filter((i) => i.path.startsWith('designs'));
    expect(warnings.map((w) => w.path)).toEqual([
      'designs[0]',
      'designs[1]',
      'designs[3]',
      'designs[4]',
    ]);
    expect(warnings.every((w) => w.severity === 'warning')).toBe(true);

    file.designs = { not: 'a list' };
    const r2 = parseImportData(file);
    expect(r2.fatal).toBeNull();
    expect(r2.layouts).toHaveLength(1);
    expect(r2.issues).toContainEqual({
      severity: 'warning',
      path: 'designs',
      message: 'Saved bins must be a list; ignored.',
    });
  });

  it('leaves bins whose design could not be added as plain bins', () => {
    const full = Array.from({ length: MAX_DESIGNS }, (_, i) => design(`design_${i}`, `Bin ${i}`));
    // The local "design_drawer" id now names something else entirely.
    full[0] = {
      ...design('design_drawer', 'Unrelated'),
      params: { ...DEFAULT_BIN_PARAMS, gridX: 6 },
    };
    const text = serializeLayouts(
      [layoutWith('Full', ['design_drawer', 'design_missing'])],
      new Date(),
      [drawer],
    );
    useDesignStore.setState({ designs: full });
    const out = importParsedFile(parseImportText(text));
    expect(out.designsRejected).toBe(1);
    expect(designs()).toHaveLength(MAX_DESIGNS);
    // Not re-pointed at the unrelated local design; unknown ids are left alone.
    expect(binDesignIds(layoutStore().layouts[out.layoutIds[0]!])).toEqual([
      undefined,
      'design_missing',
    ]);
    expect(toasts().some((t) => t.title === '1 saved bin was not added')).toBe(true);
  });

  it('adds no designs when no layout can be imported', () => {
    const text = serializeLayouts([layoutWith('One more', ['design_x'])], new Date(), [
      design('design_x', 'X'),
    ]);
    const many = Array.from({ length: LIMITS.maxLayouts }, (_, i) => createLayout(`Layout ${i}`));
    layoutStore().hydrate({ layouts: many, activeId: null });
    const out = importParsedFile(parseImportText(text));
    expect(out.layoutIds).toEqual([]);
    expect(designs()).toHaveLength(3);
    expect(toasts().at(-1)?.title).toBe('No layouts were imported');
  });

  it('does nothing for a fatal result or an empty choice', () => {
    expect(importParsedFile(parseImportText('nope')).layoutIds).toEqual([]);
    expect(importParsedFile(parseImportText(exportText('all')), []).layoutIds).toEqual([]);
    expect(designs()).toHaveLength(3);
  });
});
