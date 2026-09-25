import { beforeEach, describe, expect, it } from 'vitest';
import { createBin, createLayout } from '@/lib/layout/factory';
import { addBin, moveBins, removeBins, updateBinsMeta } from '@/lib/layout/operations';
import {
  selectActiveLayout,
  selectCanRedo,
  selectCanUndo,
  useLayoutStore,
} from '@/state/layoutStore';

const s = () => useLayoutStore.getState();
const active = () => selectActiveLayout(s())!;

beforeEach(() => {
  s().hydrate({ layouts: [], activeId: null });
});

describe('multiple layout management', () => {
  it('always starts with one layout', () => {
    expect(s().order).toHaveLength(1);
    expect(active().name).toBe('My Workshop');
  });

  it('creates, switches and keeps layouts independent', () => {
    const first = s().activeId!;
    s().apply((l) => addBin(l, { w: 1, d: 1, h: 3 }));
    const r = s().createLayout('Electronics');
    expect(r.ok).toBe(true);
    expect(active().name).toBe('Electronics');
    expect(active().bins).toHaveLength(0);
    s().setActiveLayout(first);
    expect(active().bins).toHaveLength(1);
  });

  it('rejects duplicate and empty names', () => {
    expect(s().createLayout('my workshop')).toEqual({
      ok: false,
      error: 'A layout named “my workshop” already exists.',
    });
    const id = s().activeId!;
    s().createLayout('Garage');
    expect(s().renameLayout(id, 'GARAGE').ok).toBe(false);
    expect(s().renameLayout(id, '   ').ok).toBe(false);
    expect(s().renameLayout(id, 'Workbench').ok).toBe(true);
    expect(s().layouts[id]!.name).toBe('Workbench');
  });

  it('auto-names untitled layouts uniquely', () => {
    s().createLayout();
    s().createLayout();
    const names = s().order.map((id) => s().layouts[id]!.name);
    expect(names).toEqual(['My Workshop', 'Untitled layout', 'Untitled layout 2']);
  });

  it('duplicates a layout with new ids next to the original', () => {
    const id = s().activeId!;
    s().apply((l) => addBin(l, { w: 2, d: 2, h: 3, meta: { name: 'Nuts' } }));
    const r = s().duplicateLayout(id);
    expect(r.ok).toBe(true);
    const copy = active();
    expect(copy.name).toBe('My Workshop (copy)');
    expect(copy.id).not.toBe(id);
    expect(copy.bins[0]!.name).toBe('Nuts');
    expect(copy.bins[0]!.id).not.toBe(s().layouts[id]!.bins[0]!.id);
    expect(s().order.indexOf(copy.id)).toBe(1);
  });

  it('deletes layouts, restores them, and never leaves zero layouts', () => {
    const id = s().activeId!;
    s().createLayout('Second');
    const second = s().activeId!;
    const r = s().deleteLayout(second);
    expect(r.ok).toBe(true);
    expect(s().activeId).toBe(id);
    if (r.ok) s().restoreLayout(r.value.layout, r.value.index);
    expect(s().order).toEqual([id, second]);

    s().deleteLayout(id);
    s().deleteLayout(second);
    expect(s().order).toHaveLength(1);
    expect(active().name).toBe('My Workshop');
  });

  it('imports layouts with unique names and fresh ids on collision', () => {
    const existing = active();
    const incoming = [
      { ...createLayout('My Workshop'), id: existing.id },
      createLayout('Imported'),
    ];
    const ids = s().importLayouts(incoming);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(existing.id);
    expect(s().layouts[ids[0]!]!.name).toBe('My Workshop 2');
    expect(s().activeId).toBe(ids[0]);
  });

  it('reorders layouts', () => {
    const a = s().activeId!;
    s().createLayout('B');
    s().createLayout('C');
    s().moveLayout(a, 2);
    expect(s().order.map((id) => s().layouts[id]!.name)).toEqual(['B', 'C', 'My Workshop']);
  });
});

describe('undo / redo through the store', () => {
  it('undoes and redoes edits, restoring selection', () => {
    const r = s().apply((l) => addBin(l, { w: 1, d: 1, h: 3 }));
    const binId = r.ok ? r.selection![0]! : '';
    expect(s().selection).toEqual([binId]);
    s().apply((l) => moveBins(l, [binId], 2, 1));
    expect(active().bins[0]).toMatchObject({ x: 2, y: 1 });

    expect(s().undo()).toBe(true);
    expect(active().bins[0]).toMatchObject({ x: 0, y: 0 });
    expect(selectCanRedo(s())).toBe(true);

    expect(s().undo()).toBe(true);
    expect(active().bins).toHaveLength(0);
    expect(s().selection).toEqual([]);
    expect(selectCanUndo(s())).toBe(false);
    expect(s().undo()).toBe(false);

    s().redo();
    s().redo();
    expect(active().bins[0]).toMatchObject({ x: 2, y: 1 });
    expect(s().redo()).toBe(false);
  });

  it('does not record failed operations', () => {
    s().apply((l) => addBin(l, { w: 1, d: 1, h: 3 }));
    const before = s().histories[s().activeId!]!.past.length;
    const r = s().apply((l) => moveBins(l, [l.bins[0]!.id], -5, 0));
    expect(r.ok).toBe(false);
    expect(s().histories[s().activeId!]!.past.length).toBe(before);
  });

  it('coalesces typing into one undo step', () => {
    s().apply((l) => addBin(l, { w: 1, d: 1, h: 3 }));
    const id = active().bins[0]!.id;
    for (const name of ['M', 'M3', 'M3 S', 'M3 Screws']) {
      s().apply((l) => updateBinsMeta(l, [id], { name }), { coalesceKey: `name:${id}` });
    }
    expect(active().bins[0]!.name).toBe('M3 Screws');
    s().undo();
    expect(active().bins[0]!.name).toBe('');
  });

  it('keeps history per layout', () => {
    s().apply((l) => addBin(l, { w: 1, d: 1, h: 3 }));
    const first = s().activeId!;
    s().createLayout('Other');
    expect(selectCanUndo(s())).toBe(false);
    s().setActiveLayout(first);
    expect(selectCanUndo(s())).toBe(true);
  });

  it('filters selection to bins that exist', () => {
    const layout = createLayout('Sel', {
      bins: [createBin({ id: 'a' }), createBin({ id: 'b', x: 1 })],
    });
    s().hydrate({ layouts: [layout], activeId: layout.id });
    s().select(['a', 'zzz', 'a']);
    expect(s().selection).toEqual(['a']);
    s().toggleSelection('b');
    expect(s().selection).toEqual(['a', 'b']);
    s().apply((l) => removeBins(l, ['a']));
    expect(s().selection).toEqual([]);
    s().selectAll();
    expect(s().selection).toEqual(['b']);
  });
});
