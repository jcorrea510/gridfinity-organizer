import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_BIN_PARAMS } from '@/lib/bin-generator/params';
import { createBin, createLayout } from '@/lib/layout/factory';
import { buildExportFile, parseImportData } from '@/lib/persistence/serialize';
import { layoutPrintList, paramsForBin } from '@/features/designer/designActions';
import { MAX_DESIGNS } from '@/lib/persistence/designs';
import {
  DESIGN_DRAFT_STORAGE_KEY,
  DESIGNS_STORAGE_KEY,
  designDisplayName,
  hasUnsavedDraftWork,
  isDraftDirty,
  useDesignStore,
} from '@/state/designStore';
import { useToastStore } from '@/state/toastStore';
import type { BinDesign } from '@/types/design';

const s = () => useDesignStore.getState();

beforeEach(() => {
  localStorage.clear();
  useDesignStore.setState({ designs: [] });
  s().newDraft();
});

describe('design store', () => {
  it('saves a new design and then updates it in place', () => {
    s().setDraftParams({ gridX: 3, compartmentsX: 4 });
    s().setDraftDetails({ name: '  Bits  ', color: 'blue' });
    expect(isDraftDirty(s())).toBe(true);
    const first = s().saveDraft()!;
    expect(first.name).toBe('Bits');
    expect(s().designs).toHaveLength(1);
    expect(s().draft.designId).toBe(first.id);
    expect(isDraftDirty(s())).toBe(false);

    s().setDraftParams({ heightUnits: 4 });
    expect(isDraftDirty(s())).toBe(true);
    const updated = s().saveDraft()!;
    expect(updated.id).toBe(first.id);
    expect(s().designs).toHaveLength(1);
    expect(s().designs[0]!.params.heightUnits).toBe(4);
  });

  it('saves as new without touching the original', () => {
    s().setDraftDetails({ name: 'Tray' });
    const a = s().saveDraft()!;
    s().setDraftParams({ gridY: 4 });
    const b = s().saveDraftAsNew()!;
    expect(b.id).not.toBe(a.id);
    expect(b.name).toBe('Tray copy');
    expect(s().designs.find((d) => d.id === a.id)!.params.gridY).toBe(2);
    expect(s().draft.designId).toBe(b.id);
  });

  it('keeps parameters valid', () => {
    s().setDraftParams({ gridX: 500, wallMm: -1 } as never);
    expect(s().draft.params.gridX).toBe(20);
    expect(s().draft.params.wallMm).toBe(0.8);
  });

  it('opens, duplicates, deletes and restores', () => {
    const a = s().saveDraft()!;
    s().newDraft();
    expect(s().openDesign(a.id)).toBe(true);
    expect(s().draft.designId).toBe(a.id);
    const copy = s().duplicateDesign(a.id)!;
    expect(s().designs.map((d) => d.id)).toEqual([a.id, copy.id]);
    s().deleteDesign(a.id);
    expect(s().draft.designId).toBeNull();
    s().restoreDesign(a, 0);
    expect(s().designs.map((d) => d.id)).toEqual([a.id, copy.id]);
    expect(designDisplayName({ name: '', params: DEFAULT_BIN_PARAMS })).toBe(
      '2×2 · 6U · lip · scoop · label',
    );
  });

  it('merges imports, skipping duplicates and re-keying id clashes', () => {
    const mine = s().saveDraft()!;
    const sameContent = { ...mine, id: 'design_other' };
    const clash = { ...mine, name: 'Different', params: { ...mine.params, gridX: 5 } };
    const r = s().importDesigns([sameContent, clash]);
    expect(r.skipped).toBe(1);
    expect(r.added).toBe(1);
    expect(r.idMap['design_other']).toBe(mine.id);
    expect(r.idMap[mine.id]).not.toBe(mine.id);
    expect(s().designs).toHaveLength(2);
  });

  it('stores designs and the draft under separate keys', async () => {
    s().setDraftDetails({ name: 'Draft only' });
    s().saveDraft();
    s().setDraftDetails({ name: 'Edited' });
    await Promise.resolve();
    const saved = JSON.parse(localStorage.getItem(DESIGNS_STORAGE_KEY)!);
    const draft = JSON.parse(localStorage.getItem(DESIGN_DRAFT_STORAGE_KEY)!);
    expect(saved.designs).toHaveLength(1);
    expect(saved.designs[0].name).toBe('Draft only');
    expect(draft.name).toBe('Edited');
  });
});

describe('the saved-bin limit', () => {
  const fill = (n: number): BinDesign[] =>
    Array.from({ length: n }, (_, i) => ({
      id: `design_${i}`,
      name: `Bin ${i}`,
      notes: '',
      color: 'neutral',
      params: { ...DEFAULT_BIN_PARAMS },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }));

  beforeEach(() => useToastStore.setState({ toasts: [] }));

  it('refuses new designs when full and never drops existing ones', () => {
    const full = fill(MAX_DESIGNS);
    useDesignStore.setState({ designs: full });
    s().setDraftDetails({ name: 'One too many' });
    expect(s().saveDraft()).toBeNull();
    expect(s().saveDraftAsNew()).toBeNull();
    expect(s().duplicateDesign('design_0')).toBeNull();
    expect(s().restoreDesign({ ...full[0]!, id: 'design_gone' }, 0)).toBe(false);
    expect(s().designs).toBe(full);
    expect(useToastStore.getState().toasts.at(-1)?.title).toBe(
      `You can keep up to ${MAX_DESIGNS} saved bins`,
    );
    // Editing an existing design still works.
    s().openDesign('design_3');
    s().setDraftParams({ gridX: 4 });
    expect(s().saveDraft()?.id).toBe('design_3');
    expect(s().designs).toHaveLength(MAX_DESIGNS);
  });

  it('imports only as many designs as fit, keeping all existing ones', () => {
    useDesignStore.setState({ designs: fill(MAX_DESIGNS - 1) });
    const incoming = fill(3).map((d, i) => ({
      ...d,
      id: `design_new_${i}`,
      name: `New ${i}`,
    }));
    const r = s().importDesigns([fill(1)[0]!, ...incoming]);
    expect(r).toMatchObject({ added: 1, skipped: 1, rejected: 2 });
    expect(Object.keys(r.idMap).sort()).toEqual(['design_0', 'design_new_0']);
    expect(s().designs).toHaveLength(MAX_DESIGNS);
    expect(s().designs.some((d) => d.id === `design_${MAX_DESIGNS - 2}`)).toBe(true);
  });
});

describe('unsaved work in the draft', () => {
  it('is nothing for a fresh or preset draft, and edits otherwise', () => {
    expect(hasUnsavedDraftWork(s())).toBe(false);
    s().newDraft({ gridX: 2, gridY: 1, heightUnits: 3, compartmentsX: 3, compartmentsY: 1 });
    expect(hasUnsavedDraftWork(s())).toBe(false);
    s().setDraftParams({ gridY: 3 });
    expect(hasUnsavedDraftWork(s())).toBe(true);
    const d = s().saveDraft()!;
    expect(hasUnsavedDraftWork(s())).toBe(false);
    s().setDraftDetails({ notes: 'm3' });
    expect(hasUnsavedDraftWork(s())).toBe(true);
    // A deleted design's draft is no longer saved anywhere.
    s().openDesign(d.id);
    s().deleteDesign(d.id);
    expect(hasUnsavedDraftWork(s())).toBe(true);
  });
});

describe('designs in layouts and files', () => {
  it('generates print parameters from a placed design at the bin’s size', () => {
    s().setDraftParams({ compartmentsX: 3, magnetHoles: true });
    const design = s().saveDraft()!;
    const bin = createBin({
      w: 1,
      d: 3,
      h: 4,
      rotation: 90,
      stackingLip: false,
      designId: design.id,
    });
    const p = paramsForBin(bin, s().designs);
    expect(p).toMatchObject({ gridX: 3, gridY: 1, heightUnits: 4, stackingLip: false });
    expect(p.compartmentsX).toBe(3);
    expect(p.magnetHoles).toBe(true);
    // Plain bins print as standard open bins.
    expect(paramsForBin(createBin({ w: 2, d: 2, h: 3 }), []).compartmentsX).toBe(1);
  });

  it('groups a layout into unique parts with counts', () => {
    const layout = createLayout('Drawer', { grid: { cols: 6, rows: 6 } });
    layout.bins = [
      createBin({ x: 0, y: 0, w: 1, d: 1, h: 3 }),
      createBin({ x: 1, y: 0, w: 1, d: 1, h: 3 }),
      createBin({ x: 2, y: 0, w: 2, d: 1, h: 3 }),
    ];
    const list = layoutPrintList(layout, []);
    expect(list.map((i) => i.count).sort()).toEqual([1, 2]);
  });

  it('round-trips designs through the export file', () => {
    const design = s().saveDraft()!;
    const layout = createLayout('Drawer', { grid: { cols: 4, rows: 4 } });
    layout.bins = [createBin({ w: 2, d: 2, h: 6, designId: design.id })];
    const file = JSON.parse(JSON.stringify(buildExportFile([layout], new Date(), [design])));
    const r = parseImportData(file);
    expect(r.fatal).toBeNull();
    expect(r.designs).toEqual([design]);
    expect(r.layouts[0]!.bins[0]!.designId).toBe(design.id);
    // Files without designs still import.
    expect(parseImportData(buildExportFile([layout])).designs).toEqual([]);
  });
});
