/**
 * Document store: all layouts, which one is active, the selection, and
 * per-layout undo/redo history.
 *
 * Every edit goes through `apply(op)`, where `op` is a pure operation from
 * `src/lib/layout/operations.ts`. `apply` records the previous state (layout +
 * selection) in that layout's history before committing — that is the whole
 * undo/redo system. Nothing else writes to `layouts`.
 */
import { create } from 'zustand';
import { LIMITS } from '@/config/gridfinity';
import {
  canRedo,
  canUndo,
  createHistory,
  type History,
  record,
  redo as historyRedo,
  seal,
  undo as historyUndo,
} from '@/lib/history/history';
import {
  cloneLayout,
  createLayout as makeLayout,
  namesEqual,
  normalizeName,
  nowIso,
  uniqueName,
} from '@/lib/layout/factory';
import type { OpResult } from '@/lib/layout/operations';
import type { LoadResult } from '@/lib/persistence/repository';
import { createId } from '@/lib/utils/id';
import type { GridSize, Layout } from '@/types/layout';

export interface HistoryEntry {
  layout: Layout;
  selection: string[];
}

export type Result<T = void> = { ok: true; value: T } | { ok: false; error: string };

export interface ApplyOptions {
  /** Consecutive edits with the same key within ~1 s merge into one undo step. */
  coalesceKey?: string;
  /** Target a layout other than the active one. */
  layoutId?: string;
}

export interface LayoutStoreState {
  hydrated: boolean;
  layouts: Record<string, Layout>;
  order: string[];
  activeId: string | null;
  /** Selected bin ids in the active layout. */
  selection: string[];
  histories: Record<string, History<HistoryEntry>>;
}

export interface LayoutStoreActions {
  hydrate(result: Pick<LoadResult, 'layouts' | 'activeId'>): void;

  createLayout(name?: string, options?: { grid?: GridSize; template?: Layout }): Result<string>;
  renameLayout(id: string, name: string): Result;
  duplicateLayout(id: string): Result<string>;
  deleteLayout(id: string): Result<{ layout: Layout; index: number }>;
  restoreLayout(layout: Layout, index: number): void;
  setActiveLayout(id: string): void;
  moveLayout(id: string, toIndex: number): void;
  importLayouts(layouts: readonly Layout[]): string[];
  resetAll(): void;

  apply(op: (layout: Layout) => OpResult, options?: ApplyOptions): OpResult;
  undo(): boolean;
  redo(): boolean;
  /** End the current coalescing group (e.g. when an input loses focus). */
  sealHistory(): void;

  select(ids: readonly string[]): void;
  addToSelection(ids: readonly string[]): void;
  toggleSelection(id: string): void;
  clearSelection(): void;
  selectAll(): void;
}

export type LayoutStore = LayoutStoreState & LayoutStoreActions;

export const DEFAULT_LAYOUT_NAME = 'My Workshop';

function initialState(): LayoutStoreState {
  return {
    hydrated: false,
    layouts: {},
    order: [],
    activeId: null,
    selection: [],
    histories: {},
  };
}

function existingNames(state: LayoutStoreState, exceptId?: string): string[] {
  return state.order.filter((id) => id !== exceptId).map((id) => state.layouts[id]?.name ?? '');
}

function filterSelection(selection: readonly string[], layout: Layout | undefined): string[] {
  if (!layout || selection.length === 0) return [];
  const ids = new Set(layout.bins.map((b) => b.id));
  return selection.filter((id) => ids.has(id));
}

export const useLayoutStore = create<LayoutStore>()((set, get) => ({
  ...initialState(),

  hydrate({ layouts, activeId }) {
    let list = layouts.slice(0, LIMITS.maxLayouts);
    if (list.length === 0) list = [makeLayout(DEFAULT_LAYOUT_NAME)];
    const map: Record<string, Layout> = {};
    for (const l of list) map[l.id] = l;
    const active = activeId && map[activeId] ? activeId : list[0]!.id;
    set({
      hydrated: true,
      layouts: map,
      order: list.map((l) => l.id),
      activeId: active,
      selection: [],
      histories: {},
    });
  },

  createLayout(name, options = {}) {
    const state = get();
    if (state.order.length >= LIMITS.maxLayouts) {
      return { ok: false, error: `You can have at most ${LIMITS.maxLayouts} layouts.` };
    }
    let finalName: string;
    if (name !== undefined && normalizeName(name)) {
      finalName = normalizeName(name);
      if (existingNames(state).some((n) => namesEqual(n, finalName))) {
        return { ok: false, error: `A layout named “${finalName}” already exists.` };
      }
    } else {
      finalName = uniqueName('Untitled layout', existingNames(state));
    }
    const layout = options.template
      ? cloneLayout(options.template, finalName)
      : makeLayout(finalName, { grid: options.grid });
    set({
      layouts: { ...state.layouts, [layout.id]: layout },
      order: [...state.order, layout.id],
      activeId: layout.id,
      selection: [],
    });
    return { ok: true, value: layout.id };
  },

  renameLayout(id, name) {
    const state = get();
    const layout = state.layouts[id];
    if (!layout) return { ok: false, error: 'That layout no longer exists.' };
    const clean = normalizeName(name);
    if (!clean) return { ok: false, error: 'Layout name cannot be empty.' };
    if (existingNames(state, id).some((n) => namesEqual(n, clean))) {
      return { ok: false, error: `A layout named “${clean}” already exists.` };
    }
    if (clean === layout.name) return { ok: true, value: undefined };
    const result = get().apply(
      (l) => ({ ok: true, layout: { ...l, name: clean, updatedAt: nowIso() } }),
      {
        layoutId: id,
      },
    );
    return result.ok ? { ok: true, value: undefined } : { ok: false, error: result.error };
  },

  duplicateLayout(id) {
    const state = get();
    const source = state.layouts[id];
    if (!source) return { ok: false, error: 'That layout no longer exists.' };
    if (state.order.length >= LIMITS.maxLayouts) {
      return { ok: false, error: `You can have at most ${LIMITS.maxLayouts} layouts.` };
    }
    const copy = cloneLayout(source, uniqueName(source.name, existingNames(state), 'copy'));
    const index = state.order.indexOf(id);
    const order = state.order.slice();
    order.splice(index + 1, 0, copy.id);
    set({
      layouts: { ...state.layouts, [copy.id]: copy },
      order,
      activeId: copy.id,
      selection: [],
    });
    return { ok: true, value: copy.id };
  },

  deleteLayout(id) {
    const state = get();
    const layout = state.layouts[id];
    if (!layout) return { ok: false, error: 'That layout no longer exists.' };
    const index = state.order.indexOf(id);
    const order = state.order.filter((x) => x !== id);
    const layouts = { ...state.layouts };
    delete layouts[id];
    const histories = { ...state.histories };
    delete histories[id];

    // Always keep at least one layout so the editor is never without a document.
    if (order.length === 0) {
      const fresh = makeLayout(DEFAULT_LAYOUT_NAME);
      layouts[fresh.id] = fresh;
      order.push(fresh.id);
    }
    const activeId =
      state.activeId === id ? order[Math.min(index, order.length - 1)]! : state.activeId;
    set({
      layouts,
      order,
      histories,
      activeId,
      selection: state.activeId === id ? [] : state.selection,
    });
    return { ok: true, value: { layout, index } };
  },

  restoreLayout(layout, index) {
    const state = get();
    let restored = layout;
    if (state.layouts[layout.id]) restored = { ...layout, id: createId('layout_') };
    if (existingNames(state).some((n) => namesEqual(n, restored.name))) {
      restored = { ...restored, name: uniqueName(restored.name, existingNames(state)) };
    }
    const order = state.order.slice();
    order.splice(Math.max(0, Math.min(index, order.length)), 0, restored.id);
    set({
      layouts: { ...state.layouts, [restored.id]: restored },
      order,
      activeId: restored.id,
      selection: [],
    });
  },

  setActiveLayout(id) {
    const state = get();
    if (!state.layouts[id] || state.activeId === id) return;
    set({ activeId: id, selection: [] });
  },

  moveLayout(id, toIndex) {
    const state = get();
    const from = state.order.indexOf(id);
    if (from < 0) return;
    const order = state.order.slice();
    order.splice(from, 1);
    order.splice(Math.max(0, Math.min(toIndex, order.length)), 0, id);
    set({ order });
  },

  importLayouts(incoming) {
    const state = get();
    const layouts = { ...state.layouts };
    const order = state.order.slice();
    const names = existingNames(state);
    const ids: string[] = [];
    for (const raw of incoming) {
      if (order.length >= LIMITS.maxLayouts) break;
      const id = layouts[raw.id] ? createId('layout_') : raw.id;
      const name = uniqueName(raw.name, names);
      names.push(name);
      layouts[id] = { ...raw, id, name, updatedAt: nowIso() };
      order.push(id);
      ids.push(id);
    }
    if (ids.length > 0) set({ layouts, order, activeId: ids[0]!, selection: [] });
    return ids;
  },

  resetAll() {
    const fresh = makeLayout(DEFAULT_LAYOUT_NAME);
    set({
      ...initialState(),
      hydrated: true,
      layouts: { [fresh.id]: fresh },
      order: [fresh.id],
      activeId: fresh.id,
    });
  },

  apply(op, options = {}) {
    const state = get();
    const id = options.layoutId ?? state.activeId;
    const layout = id ? state.layouts[id] : undefined;
    if (!id || !layout) return { ok: false, error: 'No layout is open.' };
    const result = op(layout);
    if (!result.ok) return result;
    const isActive = id === state.activeId;
    const history = record(
      state.histories[id] ?? createHistory<HistoryEntry>(),
      { layout, selection: isActive ? state.selection : [] },
      { coalesceKey: options.coalesceKey ?? null },
    );
    set({
      layouts: { ...state.layouts, [id]: result.layout },
      histories: { ...state.histories, [id]: history },
      selection: isActive
        ? filterSelection(result.selection ?? state.selection, result.layout)
        : state.selection,
    });
    return result;
  },

  undo() {
    const state = get();
    const id = state.activeId;
    const layout = id ? state.layouts[id] : undefined;
    const history = id ? state.histories[id] : undefined;
    if (!id || !layout || !history) return false;
    const step = historyUndo(history, { layout, selection: state.selection });
    if (!step) return false;
    set({
      layouts: { ...state.layouts, [id]: step.value.layout },
      histories: { ...state.histories, [id]: step.history },
      selection: filterSelection(step.value.selection, step.value.layout),
    });
    return true;
  },

  redo() {
    const state = get();
    const id = state.activeId;
    const layout = id ? state.layouts[id] : undefined;
    const history = id ? state.histories[id] : undefined;
    if (!id || !layout || !history) return false;
    const step = historyRedo(history, { layout, selection: state.selection });
    if (!step) return false;
    set({
      layouts: { ...state.layouts, [id]: step.value.layout },
      histories: { ...state.histories, [id]: step.history },
      selection: filterSelection(step.value.selection, step.value.layout),
    });
    return true;
  },

  sealHistory() {
    const state = get();
    const id = state.activeId;
    const history = id ? state.histories[id] : undefined;
    if (!id || !history) return;
    const sealed = seal(history);
    if (sealed !== history) set({ histories: { ...state.histories, [id]: sealed } });
  },

  select(ids) {
    const layout = get().activeId ? get().layouts[get().activeId!] : undefined;
    const next = filterSelection([...new Set(ids)], layout);
    const current = get().selection;
    if (next.length === current.length && next.every((id, i) => id === current[i])) return;
    set({ selection: next });
  },

  addToSelection(ids) {
    get().select([...get().selection, ...ids]);
  },

  toggleSelection(id) {
    const sel = get().selection;
    get().select(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  },

  clearSelection() {
    if (get().selection.length > 0) set({ selection: [] });
  },

  selectAll() {
    const layout = get().activeId ? get().layouts[get().activeId!] : undefined;
    if (layout) get().select(layout.bins.map((b) => b.id));
  },
}));

/* -------------------------------------------------------------------------- */
/* Selectors                                                                  */
/* -------------------------------------------------------------------------- */

export function selectActiveLayout(s: LayoutStoreState): Layout | null {
  return s.activeId ? (s.layouts[s.activeId] ?? null) : null;
}

export function selectCanUndo(s: LayoutStoreState): boolean {
  return s.activeId ? canUndo(s.histories[s.activeId]) : false;
}

export function selectCanRedo(s: LayoutStoreState): boolean {
  return s.activeId ? canRedo(s.histories[s.activeId]) : false;
}

export function useActiveLayout(): Layout | null {
  return useLayoutStore(selectActiveLayout);
}

/** Non-reactive accessor for event handlers. */
export function getActiveLayout(): Layout | null {
  return selectActiveLayout(useLayoutStore.getState());
}
