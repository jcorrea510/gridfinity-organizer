/**
 * User-level commands.
 *
 * Buttons, menus, keyboard shortcuts and the context menu all call these
 * functions, so every entry point behaves identically: each command runs a
 * pure operation through the document store (which records undo history),
 * then reports the outcome through toasts and screen-reader announcements.
 */
import type { SizePreset } from '@/config/gridfinity';
import { binWorldRect, cellsWorldRect } from '@/lib/canvas/coords';
import type { AlignMode, DistributeAxis } from '@/lib/geometry/align';
import { boundsOf, normalizeRotation, type Point } from '@/lib/geometry/rect';
import { binDisplayName } from '@/lib/layout/factory';
import {
  addBin as addBinOp,
  addBinAt,
  alignBins,
  clearBins,
  distributeBins,
  duplicateBins,
  insertBinGroup,
  moveBins,
  type NewBinSpec,
  type OpResult,
  removeBins,
  rotateBins,
  setBinGeometry,
  setBinRotation,
  setBinsHeight,
  setGridSize,
  trimGridToBins,
  updateBinsMeta,
  updateSettings,
} from '@/lib/layout/operations';
import { parseImportData } from '@/lib/persistence/serialize';
import { IDLE, useInteractionStore } from '@/state/interactionStore';
import { getActiveLayout, useLayoutStore } from '@/state/layoutStore';
import { usePrefsStore, type Workspace } from '@/state/prefsStore';
import { announce, toast } from '@/state/toastStore';
import { confirmAction, useUiStore } from '@/state/uiStore';
import { getViewport, useViewStore } from '@/state/viewStore';
import type { Bin, BinGeometry, BinPatch, GridSize, Layout, LayoutSettings } from '@/types/layout';

const store = () => useLayoutStore.getState();

function report(result: OpResult, quietErrors = false): result is Extract<OpResult, { ok: true }> {
  if (!result.ok && !quietErrors) toast.warning(result.error);
  else if (!result.ok) announce(result.error);
  return result.ok;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function revealBins(ids: readonly string[]): void {
  const layout = getActiveLayout();
  if (!layout) return;
  const set = new Set(ids);
  const b = boundsOf(layout.bins.filter((x) => set.has(x.id)));
  if (b) useViewStore.getState().ensureVisible(layout.id, cellsWorldRect(b));
}

/* -------------------------------------------------------------------------- */
/* Bins                                                                       */
/* -------------------------------------------------------------------------- */

export interface AddBinOptions {
  h?: number;
  /** Place at this cell (falls back to the nearest free spot). */
  at?: Point;
  meta?: NewBinSpec['meta'];
  /**
   * When the bin doesn't fit as it is, try it a quarter turn round (its
   * `rotation` records the turn, so its print file keeps its own shape).
   */
  rotateToFit?: boolean;
}

export function addBin(size: SizePreset, options: AddBinOptions = {}): string | null {
  const prefs = usePrefsStore.getState();
  const spec: NewBinSpec = {
    w: size.w,
    d: size.d,
    h: options.h ?? prefs.newBinHeight,
    meta: options.meta,
  };
  const place = (l: Layout, s: NewBinSpec) =>
    options.at ? addBinAt(l, s, options.at) : addBinOp(l, s);
  let turned = false;
  const result = store().apply((l) => {
    const first = place(l, spec);
    if (first.ok || !options.rotateToFit || spec.w === spec.d) return first;
    const rotation = normalizeRotation((spec.meta?.rotation ?? 0) + 90);
    const second = place(l, { ...spec, w: spec.d, d: spec.w, meta: { ...spec.meta, rotation } });
    turned = second.ok;
    return second.ok ? second : first;
  });
  if (!report(result)) return null;
  // Saved designs have their own list in the library; keep "recent" for plain sizes.
  if (!spec.meta?.designId) prefs.pushRecentSize({ w: size.w, d: size.d });
  const id = result.selection?.[0] ?? null;
  if (id) {
    revealBins([id]);
    const bin = result.layout.bins.find((b) => b.id === id);
    if (bin) {
      announce(
        `Added ${bin.w} by ${bin.d} bin at column ${bin.x}, row ${bin.y}${turned ? ', turned to fit' : ''}.`,
      );
    }
    if (turned) toast.info('Turned a quarter turn to fit', 'It didn’t fit the other way round.');
  }
  return id;
}

export function deleteSelection(): void {
  const ids = store().selection;
  if (ids.length === 0) return;
  if (report(store().apply((l) => removeBins(l, ids)))) {
    announce(`Deleted ${plural(ids.length, 'bin')}.`);
  }
}

export function deleteBins(ids: readonly string[]): void {
  if (ids.length === 0) return;
  if (report(store().apply((l) => removeBins(l, ids))))
    announce(`Deleted ${plural(ids.length, 'bin')}.`);
}

export function duplicateSelection(): void {
  const ids = store().selection;
  if (ids.length === 0) return;
  const result = store().apply((l) => duplicateBins(l, ids));
  if (report(result)) {
    revealBins(result.selection ?? []);
    announce(`Duplicated ${plural(ids.length, 'bin')}.`);
  }
}

export function moveSelection(dx: number, dy: number): boolean {
  const ids = store().selection;
  if (ids.length === 0) return false;
  const result = store().apply((l) => moveBins(l, ids, dx, dy), {
    coalesceKey: `nudge:${ids.join(',')}`,
  });
  if (!report(result, true)) return false;
  revealBins(ids);
  const first = result.layout.bins.find((b) => b.id === ids[0]);
  if (first && ids.length === 1) announce(`Moved to column ${first.x}, row ${first.y}.`);
  return true;
}

/** Commit a drag. Errors are reported loudly because the user released on an invalid spot. */
export function moveBinsBy(ids: readonly string[], dx: number, dy: number): boolean {
  if (dx === 0 && dy === 0) return true;
  return report(store().apply((l) => moveBins(l, ids, dx, dy)));
}

export function rotateSelection(): void {
  const ids = store().selection;
  if (ids.length === 0) return;
  if (report(store().apply((l) => rotateBins(l, ids)))) announce('Rotated 90°.');
}

export function alignSelection(mode: AlignMode): void {
  const ids = store().selection;
  report(store().apply((l) => alignBins(l, ids, mode)));
}

export function distributeSelection(axis: DistributeAxis): void {
  const ids = store().selection;
  report(store().apply((l) => distributeBins(l, ids, axis)));
}

export function updateBins(ids: readonly string[], patch: BinPatch, coalesceKey?: string): void {
  if (ids.length === 0) return;
  report(
    store().apply((l) => updateBinsMeta(l, ids, patch), { coalesceKey }),
    true,
  );
}

export function setGeometry(id: string, geom: Partial<BinGeometry>): boolean {
  return report(store().apply((l) => setBinGeometry(l, id, geom)));
}

export function setRotation(id: string, rotation: number): boolean {
  return report(store().apply((l) => setBinRotation(l, id, rotation)));
}

export function setHeight(ids: readonly string[], h: number): void {
  if (ids.length === 0) return;
  report(store().apply((l) => setBinsHeight(l, ids, h)));
}

/* -------------------------------------------------------------------------- */
/* Clipboard                                                                  */
/* -------------------------------------------------------------------------- */

export const CLIPBOARD_MIME_MARKER = 'gridfinity-organizer/bins';

export function serializeClipboard(bins: readonly Bin[]): string {
  return JSON.stringify({ type: CLIPBOARD_MIME_MARKER, version: 1, bins });
}

/** Parse clipboard text produced by `serializeClipboard`; returns null for anything else. */
export function parseClipboard(text: string): Bin[] | null {
  if (!text || !text.includes(CLIPBOARD_MIME_MARKER)) return null;
  try {
    const data: unknown = JSON.parse(text);
    if (typeof data !== 'object' || data === null) return null;
    const { type, bins } = data as { type?: unknown; bins?: unknown };
    if (type !== CLIPBOARD_MIME_MARKER || !Array.isArray(bins)) return null;
    // Reuse import validation: wrap the bins in a synthetic layout.
    const result = parseImportData({ name: 'Clipboard', grid: { cols: 100, rows: 100 }, bins });
    return result.layouts[0]?.bins ?? null;
  } catch {
    return null;
  }
}

/** Copy the selection. Returns the serialised payload for the system clipboard. */
export function copySelection(): string | null {
  const layout = getActiveLayout();
  const ids = new Set(store().selection);
  if (!layout || ids.size === 0) return null;
  const bins = layout.bins.filter((b) => ids.has(b.id));
  useViewStore.getState().setClipboard({ bins, sourceLayoutId: layout.id });
  announce(`Copied ${plural(bins.length, 'bin')}.`);
  return serializeClipboard(bins);
}

export function cutSelection(): string | null {
  const payload = copySelection();
  if (payload) deleteSelection();
  return payload;
}

/**
 * Paste bins. Uses `bins` when given (from the system clipboard), otherwise
 * the internal clipboard. `at` places the group's top-left at a cell.
 */
export function paste(options: { bins?: Bin[]; at?: Point } = {}): void {
  const clip = useViewStore.getState().clipboard;
  const bins = options.bins ?? clip?.bins;
  if (!bins || bins.length === 0) {
    toast.info('Nothing to paste', 'Copy some bins first (Ctrl/⌘ + C).');
    return;
  }
  const result = store().apply((l) => insertBinGroup(l, bins, options.at ?? null));
  if (report(result)) {
    revealBins(result.selection ?? []);
    announce(`Pasted ${plural(bins.length, 'bin')}.`);
  }
}

/* -------------------------------------------------------------------------- */
/* History & selection                                                        */
/* -------------------------------------------------------------------------- */

export function undo(): void {
  if (store().undo()) announce('Undone.');
  else announce('Nothing to undo.');
}

export function redo(): void {
  if (store().redo()) announce('Redone.');
  else announce('Nothing to redo.');
}

export function selectAll(): void {
  store().selectAll();
  announce(`Selected ${plural(store().selection.length, 'bin')}.`);
}

/** Select a single bin and bring it into view (from lists / search results). */
export function focusBin(id: string, additive = false): void {
  if (additive) store().toggleSelection(id);
  else store().select([id]);
  const layout = getActiveLayout();
  const bin = layout?.bins.find((b) => b.id === id);
  if (layout && bin) {
    useViewStore.getState().ensureVisible(layout.id, binWorldRect(bin));
    announce(
      `Selected ${binDisplayName(bin)}, ${bin.w} by ${bin.d}, column ${bin.x}, row ${bin.y}.`,
    );
  }
}

/** Select the next/previous bin in reading order (keyboard navigation). */
export function cycleSelection(direction: 1 | -1): boolean {
  const layout = getActiveLayout();
  if (!layout || layout.bins.length === 0) return false;
  const sorted = layout.bins.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const current = store().selection[store().selection.length - 1];
  const index = current ? sorted.findIndex((b) => b.id === current) : -1;
  const nextIndex = index + direction;
  if (index !== -1 && (nextIndex < 0 || nextIndex >= sorted.length)) return false;
  const next = sorted[index === -1 ? (direction === 1 ? 0 : sorted.length - 1) : nextIndex];
  if (!next) return false;
  focusBin(next.id);
  return true;
}

/* -------------------------------------------------------------------------- */
/* Workspace                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Switch between the drawer layout editor and the bin designer. Anything
 * transient from the layout editor (context menu, phone sheets, a drag in
 * progress, an open undo group) is closed so it can't act while hidden.
 */
export function setWorkspace(workspace: Workspace): void {
  const prefs = usePrefsStore.getState();
  if (prefs.workspace === workspace) return;
  const ui = useUiStore.getState();
  ui.closeContextMenu();
  if (ui.mobilePanel) ui.setMobilePanel(null);
  if (useInteractionStore.getState().interaction.kind !== 'idle') {
    useInteractionStore.getState().set(IDLE);
  }
  store().sealHistory();
  prefs.setPrefs({ workspace });
}

/* -------------------------------------------------------------------------- */
/* View                                                                       */
/* -------------------------------------------------------------------------- */

export function fitView(): void {
  const layout = getActiveLayout();
  if (layout) useViewStore.getState().fitToGrid(layout.id, layout.grid);
}

export function fitSelection(): void {
  const layout = getActiveLayout();
  const ids = new Set(store().selection);
  if (!layout) return;
  const b = boundsOf(layout.bins.filter((x) => ids.has(x.id)));
  if (!b) return fitView();
  useViewStore.getState().fitToRect(layout.id, cellsWorldRect(b), 2.5);
}

export function centerView(): void {
  const layout = getActiveLayout();
  if (layout) useViewStore.getState().centerGrid(layout.id, layout.grid);
}

export function zoomIn(): void {
  const id = store().activeId;
  if (id) useViewStore.getState().zoomBy(id, 1.25);
}

export function zoomOut(): void {
  const id = store().activeId;
  if (id) useViewStore.getState().zoomBy(id, 0.8);
}

export function resetZoom(): void {
  const id = store().activeId;
  if (id) useViewStore.getState().setZoom(id, 1);
}

export function currentZoom(): number {
  return getViewport(store().activeId).zoom;
}

/* -------------------------------------------------------------------------- */
/* Layout                                                                     */
/* -------------------------------------------------------------------------- */

export function resizeGrid(grid: GridSize): boolean {
  return report(
    store().apply((l) => setGridSize(l, grid)),
    false,
  );
}

export function trimGrid(): void {
  report(store().apply((l) => trimGridToBins(l)));
}

export function changeSettings(patch: Partial<LayoutSettings>): void {
  report(store().apply((l) => updateSettings(l, patch)));
}

export function clearLayout(): void {
  const layout = getActiveLayout();
  if (!layout || layout.bins.length === 0) return;
  confirmAction({
    title: 'Clear all bins?',
    description: `This removes all ${plural(layout.bins.length, 'bin')} from “${layout.name}”. You can undo this with Ctrl/⌘ + Z.`,
    confirmLabel: 'Clear layout',
    tone: 'danger',
    onConfirm: () => {
      if (report(store().apply(clearBins))) {
        toast.success('Layout cleared', undefined, { label: 'Undo', onClick: undo });
      }
    },
  });
}

export function createLayout(name?: string, grid?: GridSize): string | null {
  const result = store().createLayout(name, { grid });
  if (!result.ok) {
    toast.warning(result.error);
    return null;
  }
  requestAnimationFrame(fitView);
  return result.value;
}

export function createLayoutFromTemplate(template: Layout): string | null {
  const s = store();
  const names = s.order.map((id) => s.layouts[id]?.name ?? '');
  let name = template.name;
  for (let i = 2; names.some((n) => n.toLowerCase() === name.toLowerCase()); i++)
    name = `${template.name} ${i}`;
  const result = s.createLayout(name, { template });
  if (!result.ok) {
    toast.warning(result.error);
    return null;
  }
  requestAnimationFrame(fitView);
  return result.value;
}

export function duplicateLayout(id: string): void {
  const result = store().duplicateLayout(id);
  if (!result.ok) toast.warning(result.error);
  else {
    const name = store().layouts[result.value]?.name ?? '';
    toast.success(`Duplicated as “${name}”`);
    requestAnimationFrame(fitView);
  }
}

export function deleteLayout(id: string): void {
  const layout = store().layouts[id];
  if (!layout) return;
  confirmAction({
    title: `Delete “${layout.name}”?`,
    description:
      layout.bins.length > 0
        ? `This layout and its ${plural(layout.bins.length, 'bin')} will be removed from this browser. Export it first if you want a backup.`
        : 'This empty layout will be removed from this browser.',
    confirmLabel: 'Delete layout',
    tone: 'danger',
    onConfirm: () => {
      const result = store().deleteLayout(id);
      if (!result.ok) return void toast.warning(result.error);
      const { layout: removed, index } = result.value;
      toast.info(`Deleted “${removed.name}”`, undefined, {
        label: 'Undo',
        onClick: () => store().restoreLayout(removed, index),
      });
      requestAnimationFrame(fitView);
    },
  });
}

export function switchLayout(id: string): void {
  store().setActiveLayout(id);
  const layout = store().layouts[id];
  if (layout && !useViewStore.getState().viewports[id]) requestAnimationFrame(fitView);
  if (layout) announce(`Opened layout ${layout.name}.`);
}
