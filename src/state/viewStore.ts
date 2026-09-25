/**
 * Ephemeral editor view state: viewport (pan/zoom) per layout, canvas size,
 * hover information, the bin filter and the internal clipboard.
 *
 * Kept separate from the document store so high-frequency updates (panning,
 * pointer movement) never touch document subscribers.
 */
import { create } from 'zustand';
import {
  centerRect,
  fitRect,
  gridWorldRect,
  scrollIntoView,
  type Size,
  type Viewport,
  type WorldRect,
  zoomTo,
  zoomAt,
} from '@/lib/canvas/coords';
import type { Point } from '@/lib/geometry/rect';
import { type BinFilter, EMPTY_FILTER } from '@/lib/layout/search';
import type { Bin, GridSize } from '@/types/layout';

export interface ClipboardPayload {
  bins: Bin[];
  sourceLayoutId: string | null;
}

interface ViewState {
  viewports: Record<string, Viewport>;
  canvasSize: Size;
  /** Grid cell under the pointer, or null when the pointer is off-canvas. */
  hoverCell: Point | null;
  filter: BinFilter;
  clipboard: ClipboardPayload | null;
}

interface ViewActions {
  setViewport(layoutId: string, vp: Viewport): void;
  setCanvasSize(size: Size): void;
  setHoverCell(cell: Point | null): void;
  setFilter(patch: Partial<BinFilter>): void;
  clearFilter(): void;
  setClipboard(payload: ClipboardPayload | null): void;

  fitToGrid(layoutId: string, grid: GridSize): void;
  fitToRect(layoutId: string, rect: WorldRect, maxZoom?: number): void;
  centerGrid(layoutId: string, grid: GridSize): void;
  zoomBy(layoutId: string, factor: number, anchor?: Point): void;
  setZoom(layoutId: string, zoom: number, anchor?: Point): void;
  ensureVisible(layoutId: string, rect: WorldRect): void;
}

export const DEFAULT_VIEWPORT: Viewport = { x: 48, y: 48, zoom: 1 };

export const useViewStore = create<ViewState & ViewActions>()((set, get) => ({
  viewports: {},
  canvasSize: { width: 0, height: 0 },
  hoverCell: null,
  filter: EMPTY_FILTER,
  clipboard: null,

  setViewport(layoutId, vp) {
    const current = get().viewports[layoutId];
    if (current && current.x === vp.x && current.y === vp.y && current.zoom === vp.zoom) return;
    set({ viewports: { ...get().viewports, [layoutId]: vp } });
  },
  setCanvasSize(size) {
    const c = get().canvasSize;
    if (c.width === size.width && c.height === size.height) return;
    set({ canvasSize: size });
  },
  setHoverCell(cell) {
    const c = get().hoverCell;
    if (c === cell || (c && cell && c.x === cell.x && c.y === cell.y)) return;
    set({ hoverCell: cell });
  },
  setFilter(patch) {
    set({ filter: { ...get().filter, ...patch } });
  },
  clearFilter() {
    set({ filter: EMPTY_FILTER });
  },
  setClipboard(payload) {
    set({ clipboard: payload });
  },

  fitToGrid(layoutId, grid) {
    get().fitToRect(layoutId, gridWorldRect(grid));
  },
  fitToRect(layoutId, rect, maxZoom = 2) {
    const size = get().canvasSize;
    if (size.width === 0 || size.height === 0) return;
    const padding = Math.min(72, Math.max(24, Math.min(size.width, size.height) * 0.08));
    get().setViewport(layoutId, fitRect(rect, size, padding, maxZoom));
  },
  centerGrid(layoutId, grid) {
    const size = get().canvasSize;
    const vp = getViewport(layoutId);
    get().setViewport(layoutId, centerRect(gridWorldRect(grid), size, vp.zoom));
  },
  zoomBy(layoutId, factor, anchor) {
    const size = get().canvasSize;
    const a = anchor ?? { x: size.width / 2, y: size.height / 2 };
    get().setViewport(layoutId, zoomAt(getViewport(layoutId), a, factor));
  },
  setZoom(layoutId, zoom, anchor) {
    const size = get().canvasSize;
    const a = anchor ?? { x: size.width / 2, y: size.height / 2 };
    get().setViewport(layoutId, zoomTo(getViewport(layoutId), a, zoom));
  },
  ensureVisible(layoutId, rect) {
    const size = get().canvasSize;
    if (size.width === 0) return;
    get().setViewport(layoutId, scrollIntoView(getViewport(layoutId), rect, size));
  },
}));

export function getViewport(layoutId: string | null): Viewport {
  if (!layoutId) return DEFAULT_VIEWPORT;
  return useViewStore.getState().viewports[layoutId] ?? DEFAULT_VIEWPORT;
}

export function useViewport(layoutId: string | null): Viewport {
  return useViewStore((s) =>
    layoutId ? (s.viewports[layoutId] ?? DEFAULT_VIEWPORT) : DEFAULT_VIEWPORT,
  );
}
