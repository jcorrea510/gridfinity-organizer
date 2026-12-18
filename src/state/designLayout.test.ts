/**
 * Saved designs in drawer layouts: placing, editing, deleting and printing.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_BIN_PARAMS } from '@/lib/bin-generator/params';
import { createBin, createLayout } from '@/lib/layout/factory';
import {
  binOverrides,
  designBinOptions,
  editBinInDesigner,
  layoutPrintList,
  openDesignInDesigner,
  paramsForBin,
  placeDesign,
} from '@/features/designer/designActions';
import { addBin, redo, setWorkspace, undo } from '@/state/commands';
import { isDraftDirty, useDesignStore } from '@/state/designStore';
import { IDLE, useInteractionStore } from '@/state/interactionStore';
import { getActiveLayout, useLayoutStore } from '@/state/layoutStore';
import { usePrefsStore } from '@/state/prefsStore';
import { useToastStore } from '@/state/toastStore';
import { useUiStore } from '@/state/uiStore';
import type { BinDesign } from '@/types/design';
import type { Bin } from '@/types/layout';

const ds = () => useDesignStore.getState();
const layout = () => getActiveLayout()!;
const workspace = () => usePrefsStore.getState().workspace;

function design(patch: Partial<BinDesign> & { id: string }): BinDesign {
  return {
    name: 'Design',
    notes: '',
    color: 'blue',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...patch,
    params: { ...DEFAULT_BIN_PARAMS, ...patch.params },
  };
}

function useGrid(cols: number, rows: number, bins: Bin[] = []) {
  const l = createLayout('Drawer', { grid: { cols, rows }, bins });
  useLayoutStore.getState().hydrate({ layouts: [l], activeId: l.id });
}

/** Answer the pending confirmation like the dialog's confirm button does. */
function confirm() {
  const request = useUiStore.getState().confirm;
  expect(request).not.toBeNull();
  useUiStore.getState().resolveConfirm();
  request!.onConfirm();
}

beforeEach(() => {
  localStorage.clear();
  useToastStore.setState({ toasts: [] });
  useUiStore.setState({ confirm: null, contextMenu: null, mobilePanel: null });
  usePrefsStore.getState().setPrefs({ workspace: 'layout', recentSizes: [] });
  useDesignStore.setState({ designs: [] });
  ds().newDraft();
  useGrid(6, 6);
});

describe('placing a design', () => {
  const tray = design({
    id: 'design_tray',
    name: 'Tray',
    params: { gridX: 2, gridY: 2, heightUnits: 4, compartmentsX: 2 } as never,
  });

  it('adds a bin that keeps the design, avoiding other bins', () => {
    useGrid(4, 4, [createBin({ x: 0, y: 0, w: 2, d: 2 })]);
    const id = placeDesign(tray)!;
    const bin = layout().bins.find((b) => b.id === id)!;
    expect(bin).toMatchObject({ w: 2, d: 2, h: 4, name: 'Tray', color: 'blue', designId: tray.id });
    expect(bin.x === 0 && bin.y === 0).toBe(false);
    // Saved designs don't crowd the plain sizes in "Recent".
    expect(usePrefsStore.getState().recentSizes).toEqual([]);
  });

  it('is one undoable step', () => {
    const id = placeDesign(tray)!;
    expect(layout().bins.map((b) => b.id)).toEqual([id]);
    undo();
    expect(layout().bins).toEqual([]);
    redo();
    expect(layout().bins.map((b) => b.id)).toEqual([id]);
  });

  it('prints a 1U layout bin as a 1U solid block, not a 2U bin', () => {
    const p = paramsForBin(createBin({ x: 0, y: 0, w: 2, d: 1, h: 1 }), []);
    expect(p).toMatchObject({ gridX: 2, gridY: 1, heightUnits: 1, solid: true });
  });

  it('turns a design a quarter turn when only that fits, keeping its print shape', () => {
    useGrid(3, 6);
    const long = design({
      id: 'design_long',
      params: { gridX: 5, gridY: 1, compartmentsX: 5 } as never,
    });
    const id = placeDesign(long)!;
    const bin = layout().bins.find((b) => b.id === id)!;
    expect(bin).toMatchObject({ w: 1, d: 5, rotation: 90 });
    const p = paramsForBin(bin, [long]);
    expect(p).toMatchObject({ gridX: 5, gridY: 1, compartmentsX: 5 });
    expect(useToastStore.getState().toasts.at(-1)?.title).toBe('Turned a quarter turn to fit');
    undo();
    expect(layout().bins).toEqual([]);
  });

  it('turns to fit around other bins too', () => {
    // Only a 1-wide column on the right is free.
    useGrid(4, 4, [createBin({ x: 0, y: 0, w: 3, d: 4 })]);
    const wide = design({ id: 'design_wide', params: { gridX: 3, gridY: 1 } as never });
    const id = placeDesign(wide);
    const bin = layout().bins.find((b) => b.id === id)!;
    expect(bin).toMatchObject({ x: 3, y: 0, w: 1, d: 3, rotation: 90 });
  });

  it('refuses a design that fits neither way, changing nothing', () => {
    useGrid(3, 3);
    const big = design({ id: 'design_big', params: { gridX: 4, gridY: 4 } as never });
    expect(placeDesign(big)).toBeNull();
    expect(layout().bins).toEqual([]);
    expect(useToastStore.getState().toasts.at(-1)?.tone).toBe('warning');
    expect(useLayoutStore.getState().histories[layout().id]?.past ?? []).toHaveLength(0);
  });

  it('drops where it is released, or the nearest free spot (library drag)', () => {
    useGrid(6, 6, [createBin({ x: 2, y: 2, w: 2, d: 2 })]);
    const size = { w: tray.params.gridX, d: tray.params.gridY };
    const free = addBin(size, { ...designBinOptions(tray), at: { x: 0, y: 4 } })!;
    expect(layout().bins.find((b) => b.id === free)).toMatchObject({
      x: 0,
      y: 4,
      designId: tray.id,
    });
    const blocked = addBin(size, { ...designBinOptions(tray), at: { x: 2, y: 2 } })!;
    const b = layout().bins.find((x) => x.id === blocked)!;
    expect(b.designId).toBe(tray.id);
    expect(layout().bins.filter((x) => x.x === 2 && x.y === 2)).toHaveLength(1);
  });

  it('does not rotate plain library bins', () => {
    useGrid(3, 6);
    expect(addBin({ w: 5, d: 1 })).toBeNull();
  });
});

describe('editing a placed bin’s design', () => {
  const tray = design({
    id: 'design_tray',
    name: 'Tray',
    params: { gridX: 2, gridY: 1, compartmentsX: 3 } as never,
  });
  const solid = design({
    id: 'design_solid',
    name: 'Block',
    params: { solid: true, gridX: 1, gridY: 1 } as never,
  });

  beforeEach(() => {
    useDesignStore.setState({ designs: [tray, solid] });
  });

  const placed = (d: BinDesign) => {
    const id = placeDesign(d);
    return layout().bins.find((b) => b.id === id)!;
  };

  it('opens the bin’s own design, unchanged when the bin is as designed', () => {
    editBinInDesigner(placed(tray));
    expect(workspace()).toBe('designer');
    expect(ds().draft.designId).toBe(tray.id);
    expect(isDraftDirty(ds())).toBe(false);

    // A solid design is placed without a lip; that is not an edit.
    ds().newDraft();
    editBinInDesigner(placed(solid));
    expect(ds().draft.designId).toBe(solid.id);
    expect(isDraftDirty(ds())).toBe(false);
  });

  it('carries over how the placed bin was changed, in the design’s own orientation', () => {
    const bin = { ...placed(tray), w: 1, d: 3, h: 5, rotation: 90 as const, stackingLip: false };
    expect(binOverrides(bin, tray)).toEqual({ gridX: 3, heightUnits: 5, stackingLip: false });
    editBinInDesigner(bin);
    expect(ds().draft.params).toMatchObject({
      gridX: 3,
      gridY: 1,
      heightUnits: 5,
      compartmentsX: 3,
    });
    expect(isDraftDirty(ds())).toBe(true);
  });

  it('shows a 1U placed bin as the 1U solid block it prints as', () => {
    const bin = { ...placed(tray), h: 1 };
    expect(paramsForBin(bin, ds().designs)).toMatchObject({ heightUnits: 1, solid: true });
    expect(binOverrides(bin, tray)).toMatchObject({ heightUnits: 1, solid: true });
    editBinInDesigner(bin);
    expect(ds().draft.params).toMatchObject({ heightUnits: 1, solid: true, compartmentsX: 3 });
  });

  it('asks before discarding unsaved work, and does nothing if declined', () => {
    ds().setDraftDetails({ name: 'Half done' });
    ds().setDraftParams({ gridX: 4 });
    const bin = placed(tray);
    editBinInDesigner(bin);
    expect(workspace()).toBe('layout');
    expect(ds().draft.name).toBe('Half done');
    expect(useUiStore.getState().confirm?.title).toBe('Discard the bin you’re designing?');
    confirm();
    expect(ds().draft.designId).toBe(tray.id);
    expect(workspace()).toBe('designer');
  });

  it('keeps unsaved edits when the same design is already open', () => {
    ds().openDesign(tray.id);
    ds().setDraftDetails({ notes: 'still editing' });
    editBinInDesigner(placed(tray));
    expect(useUiStore.getState().confirm).toBeNull();
    expect(ds().draft.notes).toBe('still editing');
    expect(workspace()).toBe('designer');
  });

  it('starts a new draft at the bin’s size when its design was deleted', () => {
    const bin = { ...placed(tray), name: 'Old tray' };
    ds().deleteDesign(tray.id);
    editBinInDesigner(bin);
    expect(ds().draft).toMatchObject({ designId: null, name: 'Old tray', color: 'blue' });
    expect(ds().draft.params).toMatchObject({ gridX: 2, gridY: 1, compartmentsX: 1 });
  });

  it('warns instead of opening a design that is gone', () => {
    openDesignInDesigner('design_nope');
    expect(workspace()).toBe('layout');
    expect(useToastStore.getState().toasts.at(-1)?.title).toBe('That saved bin no longer exists');
  });
});

describe('deleted and renamed designs', () => {
  it('leaves placed bins valid: they print as plain bins', () => {
    const tray = design({
      id: 'design_tray',
      name: 'Tray',
      params: { gridX: 2, gridY: 2, compartmentsX: 4, magnetHoles: true } as never,
    });
    useDesignStore.setState({ designs: [tray] });
    const id = placeDesign(tray);
    const bin = layout().bins.find((b) => b.id === id)!;
    expect(paramsForBin(bin, ds().designs).compartmentsX).toBe(4);
    ds().deleteDesign(tray.id);
    expect(layout().bins[0]!.designId).toBe(tray.id);
    const p = paramsForBin(bin, ds().designs);
    expect(p).toMatchObject({
      gridX: 2,
      gridY: 2,
      compartmentsX: 1,
      magnetHoles: false,
      solid: false,
    });
    const list = layoutPrintList(layout(), ds().designs);
    expect(list).toEqual([{ params: p, name: 'Tray', count: 1 }]);
    // Undoing the delete links them up again.
    ds().restoreDesign(tray, 0);
    expect(paramsForBin(bin, ds().designs).compartmentsX).toBe(4);
  });
});

describe('print list', () => {
  it('counts identical bins together whichever way round they sit', () => {
    useGrid(8, 8, [
      createBin({ x: 0, y: 0, w: 2, d: 1, h: 3 }),
      createBin({ x: 0, y: 1, w: 1, d: 2, h: 3, rotation: 90 }),
      createBin({ x: 2, y: 0, w: 2, d: 1, h: 3, rotation: 180 }),
      // Same footprint as the first but upright the other way: a different print.
      createBin({ x: 4, y: 0, w: 1, d: 2, h: 3 }),
      createBin({ x: 5, y: 0, w: 2, d: 1, h: 4 }),
    ]);
    const list = layoutPrintList(layout(), []);
    expect(
      list.map((i) => [i.name, i.count, i.params.gridX, i.params.gridY, i.params.heightUnits]),
    ).toEqual([
      ['2×1 bin', 3, 2, 1, 3],
      ['1×2 bin', 1, 1, 2, 3],
      ['2×1 bin', 1, 2, 1, 4],
    ]);
  });

  it('counts solid blocks together whatever their lip setting', () => {
    useGrid(8, 8, [
      createBin({ x: 0, y: 0, w: 1, d: 1, h: 1, stackingLip: true }),
      createBin({ x: 1, y: 0, w: 1, d: 1, h: 1, stackingLip: false }),
    ]);
    const list = layoutPrintList(layout(), []);
    expect(list.map((i) => i.count)).toEqual([2]);
    expect(list[0]!.params).toMatchObject({ solid: true, stackingLip: false });
  });

  it('counts a design’s bins together, turned or not', () => {
    const d = design({
      id: 'design_d',
      name: 'Sorter',
      params: { gridX: 3, gridY: 1, compartmentsX: 3 } as never,
    });
    useGrid(8, 8, [
      createBin({ x: 0, y: 0, w: 3, d: 1, name: 'Sorter', designId: d.id }),
      createBin({ x: 0, y: 1, w: 1, d: 3, rotation: 270, name: 'Sorter', designId: d.id }),
    ]);
    expect(layoutPrintList(layout(), [d]).map((i) => i.count)).toEqual([2]);
  });
});

describe('switching workspace', () => {
  it('closes what belongs to the layout editor and persists the choice', () => {
    useUiStore.setState({
      contextMenu: { position: { x: 1, y: 1 }, cell: null, binId: null },
      mobilePanel: 'inspector',
    });
    useInteractionStore.getState().set({ kind: 'place-new', w: 1, d: 1, cell: null, valid: false });
    setWorkspace('designer');
    expect(workspace()).toBe('designer');
    expect(useUiStore.getState()).toMatchObject({ contextMenu: null, mobilePanel: null });
    expect(useInteractionStore.getState().interaction).toEqual(IDLE);
    expect(JSON.parse(localStorage.getItem('gfo:v1:prefs')!).state.workspace).toBe('designer');
    setWorkspace('layout');
    expect(workspace()).toBe('layout');
  });
});
