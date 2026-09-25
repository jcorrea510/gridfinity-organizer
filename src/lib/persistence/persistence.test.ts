import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '@/data/templates';
import { createBin, createLayout } from '@/lib/layout/factory';
import {
  LocalLayoutRepository,
  memoryStorage,
  StorageWriteError,
} from '@/lib/persistence/repository';
import { FILE_FORMAT, SCHEMA_VERSION } from '@/lib/persistence/schema';
import {
  buildExportFile,
  exportFileName,
  parseImportData,
  parseImportText,
  serializeLayouts,
} from '@/lib/persistence/serialize';
import { parseLayout } from '@/lib/persistence/validate';

describe('serialization', () => {
  it('round-trips layouts exactly', () => {
    const layouts = TEMPLATES.map((t) => t.build());
    const text = serializeLayouts(layouts);
    const result = parseImportText(text);
    expect(result.fatal).toBeNull();
    expect(result.issues).toEqual([]);
    expect(result.layouts).toEqual(layouts);
  });

  it('writes a documented envelope', () => {
    const file = buildExportFile([createLayout('A')], new Date('2026-01-02T03:04:05Z'));
    expect(file).toMatchObject({
      format: FILE_FORMAT,
      version: SCHEMA_VERSION,
      exportedAt: '2026-01-02T03:04:05.000Z',
      spec: { gridPitchMm: 42, heightUnitMm: 7, binGapMm: 0.5, stackingLipMm: 4.4 },
    });
    expect(file.layouts).toHaveLength(1);
  });

  it('builds safe file names', () => {
    expect(exportFileName('My Workshop / Drawer #1', new Date('2026-09-25T00:00:00Z'))).toBe(
      'my-workshop-drawer-1-2026-09-25.gridfinity.json',
    );
    expect(exportFileName('!!!', new Date('2026-09-25T00:00:00Z'))).toBe(
      'layouts-2026-09-25.gridfinity.json',
    );
  });
});

describe('import parsing', () => {
  it('rejects malformed input without throwing', () => {
    expect(parseImportText('').fatal).toMatch(/empty/);
    expect(parseImportText('{not json').fatal).toMatch(/not valid JSON/);
    expect(parseImportText('42').fatal).toMatch(/does not contain/);
    expect(parseImportText('null').fatal).toMatch(/does not contain/);
    expect(parseImportText('{"hello":"world"}').fatal).toMatch(/No layouts/);
    expect(parseImportText('{"format":"other","layouts":[]}').fatal).toMatch(/Unrecognised/);
    expect(parseImportText(`{"format":"${FILE_FORMAT}","version":99,"layouts":[]}`).fatal).toMatch(
      /version 99/,
    );
    expect(parseImportText(`{"format":"${FILE_FORMAT}","version":1,"layouts":[]}`).fatal).toMatch(
      /no layouts/,
    );
    expect(parseImportText('[1, "x", null]').fatal).toMatch(/None of the layouts/);
  });

  it('accepts a bare layout, an array, and { layout }', () => {
    const l = createLayout('One', { bins: [createBin({ name: 'A' })] });
    expect(parseImportData(JSON.parse(JSON.stringify(l))).layouts).toHaveLength(1);
    expect(parseImportData([l, l]).layouts).toHaveLength(2);
    expect(parseImportData({ layout: l }).layouts).toHaveLength(1);
  });

  it('imports valid layouts and skips invalid ones', () => {
    const good = createLayout('Good');
    const r = parseImportData({
      format: FILE_FORMAT,
      version: 1,
      layouts: [good, 'bad', { foo: 1 }],
    });
    expect(r.fatal).toBeNull();
    expect(r.layouts.map((l) => l.name)).toEqual(['Good']);
    expect(r.issues.filter((i) => i.severity === 'error')).toHaveLength(2);
  });
});

describe('layout validation', () => {
  it('repairs out-of-range values and reports them', () => {
    const { layout, issues } = parseLayout({
      name: '  Spaced   name ',
      grid: { cols: 3, rows: '2' },
      bins: [
        { x: 0, y: 0, w: 0, d: 50, h: 2.4, rotation: 45, color: 'chartreuse', tags: 'a, b' },
        { x: 'nope', y: 0, w: 1, d: 1 },
        { x: -2, y: 1, w: 1, d: 1, id: 'dup' },
        { x: 2, y: 1, w: 1, d: 1, id: 'dup' },
        42,
      ],
      settings: { allowOverlap: 'yes', baseplateStyle: 'marble', drawer: { widthMm: -1 } },
    });
    expect(layout).not.toBeNull();
    expect(layout!.name).toBe('Spaced name');
    const [a, b, c] = layout!.bins;
    expect(a).toMatchObject({
      w: 1,
      d: 20,
      h: 2,
      rotation: 90,
      color: 'neutral',
      tags: ['a', 'b'],
    });
    expect(b).toMatchObject({ x: 0, y: 1 });
    expect(c!.id).not.toBe(b!.id);
    expect(layout!.bins).toHaveLength(3);
    // Grid grows to contain the 1 × 20 bin.
    expect(layout!.grid).toEqual({ cols: 3, rows: 20 });
    expect(layout!.settings).toMatchObject({
      allowOverlap: false,
      baseplateStyle: 'thin',
      drawer: null,
    });
    expect(issues.length).toBeGreaterThan(5);
    expect(issues.every((i) => i.severity === 'warning')).toBe(true);
  });

  it('rejects non-layouts', () => {
    expect(parseLayout(null).layout).toBeNull();
    expect(parseLayout([]).layout).toBeNull();
    expect(parseLayout({ name: 'x' }).layout).toBeNull();
  });

  it('derives a missing grid from bins', () => {
    const { layout } = parseLayout({ name: 'x', bins: [{ x: 4, y: 1, w: 2, d: 2 }] });
    expect(layout!.grid).toEqual({ cols: 6, rows: 3 });
  });

  it('truncates very long text', () => {
    const { layout, issues } = parseLayout({ name: 'n'.repeat(500), bins: [] });
    expect(layout!.name.length).toBe(120);
    expect(issues.some((i) => i.message.includes('truncated'))).toBe(true);
  });
});

describe('local repository', () => {
  it('saves and loads layouts in order with the active id', async () => {
    const storage = memoryStorage();
    const repo = new LocalLayoutRepository(storage);
    const a = createLayout('A');
    const b = createLayout('B', { bins: [createBin({ name: 'M3' })] });
    await repo.saveLayout(a);
    await repo.saveLayout(b);
    await repo.saveIndex([b.id, a.id], a.id);
    const loaded = await repo.load();
    expect(loaded.layouts.map((l) => l.name)).toEqual(['B', 'A']);
    expect(loaded.activeId).toBe(a.id);
    expect(loaded.layouts[0]).toEqual(b);
    expect(loaded.recovered).toEqual([]);
  });

  it('survives corrupted entries and backs them up', async () => {
    const good = createLayout('Good');
    const storage = memoryStorage({
      'gfo:v1:index': '{broken',
      'gfo:v1:layout:bad': '{"name": ',
      'gfo:v1:layout:worse': '"just a string"',
      [`gfo:v1:layout:${good.id}`]: JSON.stringify(good),
    });
    const loaded = await new LocalLayoutRepository(storage).load();
    expect(loaded.layouts.map((l) => l.name)).toEqual(['Good']);
    expect(loaded.activeId).toBe(good.id);
    expect(loaded.recovered).toHaveLength(3);
    expect(storage.getItem('gfo:v1:layout:bad')).toBeNull();
    expect(storage.keys().filter((k) => k.startsWith('gfo:v1:backup:'))).toHaveLength(3);
  });

  it('deletes layouts and clears all data', async () => {
    const storage = memoryStorage({ unrelated: 'keep' });
    const repo = new LocalLayoutRepository(storage);
    const a = createLayout('A');
    await repo.saveLayout(a);
    await repo.deleteLayout(a.id);
    expect((await repo.load()).layouts).toEqual([]);
    await repo.saveLayout(a);
    await repo.clear();
    expect(storage.keys()).toEqual(['unrelated']);
  });

  it('reports quota errors', async () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    const repo = new LocalLayoutRepository(storage);
    await expect(repo.saveLayout(createLayout('A'))).rejects.toBeInstanceOf(StorageWriteError);
    await expect(repo.saveLayout(createLayout('A'))).rejects.toMatchObject({ quotaExceeded: true });
  });
});
