/**
 * Drag a bin size from the library onto the canvas.
 *
 * Uses window-level pointer listeners so the drag can leave the sidebar. While
 * over the canvas, the snapped drop target is shown via the interaction store
 * (same rendering path as moving bins). Mouse/pen only — on touch screens the
 * library uses tap-to-add.
 */
import { create } from 'zustand';
import type { SizePreset } from '@/config/gridfinity';
import { CELL_PX, screenToWorld } from '@/lib/canvas/coords';
import { OccupancyGrid } from '@/lib/geometry/placement';
import { rectInBounds } from '@/lib/geometry/rect';
import { canvasPointFromClient } from '@/features/canvas/canvasRegistry';
import { addBin, type AddBinOptions } from '@/state/commands';
import { IDLE, useInteractionStore } from '@/state/interactionStore';
import { getActiveLayout } from '@/state/layoutStore';
import { getViewport } from '@/state/viewStore';

interface GhostState {
  ghost: { size: SizePreset; label?: string; x: number; y: number; overCanvas: boolean } | null;
}

export const useLibraryGhost = create<GhostState>()(() => ({ ghost: null }));

const THRESHOLD = 5;

/** True for ~1 frame after a drag ended, so the trailing click is ignored. */
let suppressClick = false;

export function consumeSuppressedClick(): boolean {
  const s = suppressClick;
  suppressClick = false;
  return s;
}

/**
 * @param options extra bin settings for the drop (e.g. a saved design's height and name).
 * @param label   text shown on the drag ghost instead of the size.
 */
export function startLibraryDrag(
  e: React.PointerEvent,
  size: SizePreset,
  options: Omit<AddBinOptions, 'at'> = {},
  label?: string,
): void {
  if (e.button !== 0 || e.pointerType === 'touch') return;
  const start = { x: e.clientX, y: e.clientY };
  let dragging = false;
  let occupancy: OccupancyGrid | null = null;
  let target: { x: number; y: number } | null = null;

  const update = (clientX: number, clientY: number) => {
    const layout = getActiveLayout();
    if (!layout) return;
    const local = canvasPointFromClient(clientX, clientY);
    useLibraryGhost.setState({
      ghost: { size, label, x: clientX, y: clientY, overCanvas: local !== null },
    });
    if (!local) {
      target = null;
      useInteractionStore
        .getState()
        .set({ kind: 'place-new', w: size.w, d: size.d, cell: null, valid: false });
      return;
    }
    const world = screenToWorld(local, getViewport(layout.id));
    // Centre the bin on the pointer.
    const cell = {
      x: Math.round(world.x / CELL_PX - size.w / 2),
      y: Math.round(world.y / CELL_PX - size.d / 2),
    };
    const clamped = {
      x: Math.max(0, Math.min(cell.x, layout.grid.cols - size.w)),
      y: Math.max(0, Math.min(cell.y, layout.grid.rows - size.d)),
    };
    const rect = { ...clamped, w: size.w, d: size.d };
    occupancy ??= new OccupancyGrid(layout.grid, layout.bins);
    const valid =
      rectInBounds(rect, layout.grid) && (layout.settings.allowOverlap || occupancy.isFree(rect));
    target = clamped;
    useInteractionStore
      .getState()
      .set({ kind: 'place-new', w: size.w, d: size.d, cell: clamped, valid });
  };

  const cleanup = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey, true);
    useLibraryGhost.setState({ ghost: null });
    if (useInteractionStore.getState().interaction.kind === 'place-new') {
      useInteractionStore.getState().set(IDLE);
    }
    document.body.style.cursor = '';
  };

  const onMove = (ev: PointerEvent) => {
    if (!dragging) {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < THRESHOLD) return;
      dragging = true;
      document.body.style.cursor = 'grabbing';
    }
    update(ev.clientX, ev.clientY);
  };

  const onUp = (ev: PointerEvent) => {
    if (dragging) {
      suppressClick = true;
      requestAnimationFrame(() => (suppressClick = false));
      update(ev.clientX, ev.clientY);
      const at = target;
      cleanup();
      if (at) {
        addBin(size, { ...options, at });
        document.getElementById('canvas-viewport')?.focus({ preventScroll: true });
      }
      return;
    }
    cleanup();
  };

  const onCancel = () => cleanup();
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && dragging) {
      ev.preventDefault();
      ev.stopPropagation();
      suppressClick = true;
      requestAnimationFrame(() => (suppressClick = false));
      dragging = false;
      cleanup();
    }
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('keydown', onKey, true);
}
