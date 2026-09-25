/**
 * Pointer and wheel interactions for the canvas.
 *
 * Gestures are tracked in a ref (no React state), and all reads go through
 * store `getState()` so handlers never see stale data. Dragging updates only
 * the tiny interaction store; the document is changed once, on release,
 * which keeps undo history clean (one step per drag) and dragging smooth.
 *
 *  - mouse on a bin        → select (Shift/⌘/Ctrl toggles) and drag to move
 *  - mouse on empty space  → marquee selection (Shift adds)
 *  - space + drag / middle → pan
 *  - wheel / trackpad      → pan; Ctrl/⌘ + wheel or pinch → zoom at pointer
 *  - touch                 → one finger on a bin drags it, elsewhere pans;
 *                            two fingers pinch-zoom
 *  - Escape                → cancels the current gesture
 */
import { useEffect, useRef } from 'react';
import {
  binWorldRect,
  CELL_PX,
  rectFromPoints,
  screenToWorld,
  snapWorldDelta,
  type Viewport,
  worldRectsIntersect,
  worldToCell,
  zoomAt,
  clampZoom,
} from '@/lib/canvas/coords';
import { checkPlacement, OccupancyGrid } from '@/lib/geometry/placement';
import { clampDeltaToGrid, type Point, rectInBounds } from '@/lib/geometry/rect';
import { validateMovedBins } from '@/lib/layout/operations';
import { moveBinsBy } from '@/state/commands';
import { IDLE, useInteractionStore } from '@/state/interactionStore';
import { getActiveLayout, useLayoutStore } from '@/state/layoutStore';
import { toast } from '@/state/toastStore';
import { useUiStore } from '@/state/uiStore';
import { getViewport, useViewStore } from '@/state/viewStore';
import type { Bin } from '@/types/layout';

const DRAG_THRESHOLD = 4;
const TOUCH_DRAG_THRESHOLD = 8;
const EDGE_PAN_ZONE = 28;
const EDGE_PAN_SPEED = 14;

type Gesture =
  | { type: 'none' }
  | {
      type: 'pending-bin';
      pointerId: number;
      start: Point;
      binId: string;
      wasSelected: boolean;
      additive: boolean;
      touch: boolean;
    }
  | {
      type: 'drag-bins';
      pointerId: number;
      start: Point;
      startVp: Viewport;
      last: Point;
      ids: string[];
      moving: Bin[];
      occupancy: OccupancyGrid;
      cells: Point;
    }
  | {
      type: 'marquee';
      pointerId: number;
      startWorld: Point;
      startScreen: Point;
      additive: boolean;
      base: string[];
      moved: boolean;
    }
  | { type: 'pan'; pointerId: number; start: Point; startVp: Viewport }
  | { type: 'pinch'; startDist: number; startMid: Point; startVp: Viewport };

function localPoint(el: HTMLElement, e: { clientX: number; clientY: number }): Point {
  const r = el.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function useCanvasInteractions(
  ref: React.RefObject<HTMLDivElement | null>,
  layoutId: string,
  onPanningChange: (panning: boolean) => void,
): void {
  const gesture = useRef<Gesture>({ type: 'none' });
  const touches = useRef(new Map<number, Point>());
  const spaceHeld = useRef(false);
  const edgePan = useRef<{ raf: number; vx: number; vy: number } | null>(null);
  const panningCb = useRef(onPanningChange);
  useEffect(() => {
    panningCb.current = onPanningChange;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const setVp = (vp: Viewport) => useViewStore.getState().setViewport(layoutId, vp);
    const interaction = useInteractionStore.getState();

    /* ------------------------------ drag bins ----------------------------- */

    const updateDrag = (g: Extract<Gesture, { type: 'drag-bins' }>, pointer: Point) => {
      const layout = getActiveLayout();
      if (!layout) return;
      const vp = getViewport(layoutId);
      g.last = pointer;
      // Account for viewport movement (edge auto-pan) since the drag began.
      const worldNow = screenToWorld(pointer, vp);
      const worldStart = screenToWorld(g.start, g.startVp);
      const world = { x: worldNow.x - worldStart.x, y: worldNow.y - worldStart.y };
      const clamped = clampDeltaToGrid(
        g.moving,
        snapWorldDelta(world.x),
        snapWorldDelta(world.y),
        layout.grid,
      );
      const cellsChanged = clamped.x !== g.cells.x || clamped.y !== g.cells.y;
      g.cells = clamped;

      let valid = true;
      let reason: string | null = null;
      if (cellsChanged || useInteractionStore.getState().interaction.kind !== 'drag-bins') {
        const moved = g.moving.map((b) => ({ ...b, x: b.x + clamped.x, y: b.y + clamped.y }));
        const check = checkPlacement(moved, g.occupancy, layout.grid, layout.settings.allowOverlap);
        valid = check.valid;
        if (!valid) reason = validateMovedBins(layout, moved);
      } else {
        const current = useInteractionStore.getState().interaction;
        if (current.kind === 'drag-bins') {
          valid = current.valid;
          reason = current.reason;
        }
      }
      // Free (un-snapped) preview is limited to the grid area too.
      const minX = -Math.min(...g.moving.map((b) => b.x)) * CELL_PX;
      const minY = -Math.min(...g.moving.map((b) => b.y)) * CELL_PX;
      const maxX = (layout.grid.cols - Math.max(...g.moving.map((b) => b.x + b.w))) * CELL_PX;
      const maxY = (layout.grid.rows - Math.max(...g.moving.map((b) => b.y + b.d))) * CELL_PX;
      interaction.set({
        kind: 'drag-bins',
        ids: g.ids,
        cells: clamped,
        world: {
          x: Math.max(minX, Math.min(maxX, world.x)),
          y: Math.max(minY, Math.min(maxY, world.y)),
        },
        valid,
        reason,
      });
    };

    const beginDrag = (g: Extract<Gesture, { type: 'pending-bin' }>, pointer: Point) => {
      const layout = getActiveLayout();
      if (!layout) return;
      const selection = useLayoutStore.getState().selection;
      const ids = selection.includes(g.binId) ? selection : [g.binId];
      const set = new Set(ids);
      const moving = layout.bins.filter((b) => set.has(b.id));
      const stationary = layout.bins.filter((b) => !set.has(b.id));
      const next: Extract<Gesture, { type: 'drag-bins' }> = {
        type: 'drag-bins',
        pointerId: g.pointerId,
        start: g.start,
        startVp: getViewport(layoutId),
        last: pointer,
        ids,
        moving,
        occupancy: new OccupancyGrid(layout.grid, stationary),
        cells: { x: 0, y: 0 },
      };
      gesture.current = next;
      el.dataset.interacting = 'true';
      updateDrag(next, pointer);
    };

    const stopEdgePan = () => {
      if (edgePan.current) cancelAnimationFrame(edgePan.current.raf);
      edgePan.current = null;
    };

    // Auto-pan when dragging near the canvas edge.
    const updateEdgePan = (p: Point) => {
      const r = el.getBoundingClientRect();
      const vx = p.x < EDGE_PAN_ZONE ? 1 : p.x > r.width - EDGE_PAN_ZONE ? -1 : 0;
      const vy = p.y < EDGE_PAN_ZONE ? 1 : p.y > r.height - EDGE_PAN_ZONE ? -1 : 0;
      if (vx === 0 && vy === 0) return stopEdgePan();
      if (edgePan.current) {
        edgePan.current.vx = vx;
        edgePan.current.vy = vy;
        return;
      }
      const tick = () => {
        const g = gesture.current;
        const ep = edgePan.current;
        if (!ep || (g.type !== 'drag-bins' && g.type !== 'marquee')) return stopEdgePan();
        const vp = getViewport(layoutId);
        setVp({ ...vp, x: vp.x + ep.vx * EDGE_PAN_SPEED, y: vp.y + ep.vy * EDGE_PAN_SPEED });
        if (g.type === 'drag-bins') updateDrag(g, g.last);
        ep.raf = requestAnimationFrame(tick);
      };
      edgePan.current = { vx, vy, raf: requestAnimationFrame(tick) };
    };

    /* ------------------------------- marquee ------------------------------ */

    const updateMarquee = (g: Extract<Gesture, { type: 'marquee' }>, pointer: Point) => {
      const layout = getActiveLayout();
      if (!layout) return;
      const vp = getViewport(layoutId);
      const rect = rectFromPoints(g.startWorld, screenToWorld(pointer, vp));
      interaction.set({ kind: 'marquee', rect, additive: g.additive });
      const hits = layout.bins
        .filter((b) => worldRectsIntersect(rect, binWorldRect(b)))
        .map((b) => b.id);
      useLayoutStore.getState().select(g.additive ? [...g.base, ...hits] : hits);
    };

    /* ------------------------------ lifecycle ----------------------------- */

    const endGesture = () => {
      const g = gesture.current;
      gesture.current = { type: 'none' };
      stopEdgePan();
      delete el.dataset.interacting;
      if (g.type === 'pan' || g.type === 'pinch') panningCb.current(false);
      if (useInteractionStore.getState().interaction.kind !== 'idle') interaction.set(IDLE);
    };

    const cancelGesture = () => {
      const g = gesture.current;
      if (g.type === 'marquee') useLayoutStore.getState().select(g.base);
      endGesture();
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 2) return; // context menu
      // Overlaid UI (e.g. the empty-state card) handles its own pointer events.
      if ((e.target as Element).closest('[data-canvas-ui]')) return;
      useUiStore.getState().closeContextMenu();
      const p = localPoint(el, e);
      if (e.pointerType !== 'mouse') touches.current.set(e.pointerId, p);

      // (The canvas is focusable, so the click itself focuses it — without
      // showing a keyboard focus ring — and keyboard shortcuts keep working.)

      // Two-finger pinch cancels whatever one finger started.
      if (touches.current.size === 2) {
        const [a, b] = [...touches.current.values()] as [Point, Point];
        cancelGesture();
        gesture.current = {
          type: 'pinch',
          startDist: Math.max(1, distance(a, b)),
          startMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          startVp: getViewport(layoutId),
        };
        panningCb.current(true);
        return;
      }
      if (touches.current.size > 2) return;

      if (e.button === 1 || spaceHeld.current) {
        e.preventDefault();
        gesture.current = {
          type: 'pan',
          pointerId: e.pointerId,
          start: p,
          startVp: getViewport(layoutId),
        };
        el.setPointerCapture(e.pointerId);
        panningCb.current(true);
        return;
      }
      if (e.button !== 0) return;

      const binEl = (e.target as Element).closest<HTMLElement>('[data-bin-id]');
      const store = useLayoutStore.getState();
      if (binEl) {
        const id = binEl.dataset.binId!;
        const additive = e.shiftKey || e.metaKey || e.ctrlKey;
        const wasSelected = store.selection.includes(id);
        if (additive) {
          store.toggleSelection(id);
          if (wasSelected) return; // deselected — nothing to drag
        } else if (!wasSelected) {
          store.select([id]);
        }
        gesture.current = {
          type: 'pending-bin',
          pointerId: e.pointerId,
          start: p,
          binId: id,
          wasSelected,
          additive,
          touch: e.pointerType === 'touch',
        };
        el.setPointerCapture(e.pointerId);
        return;
      }

      // Empty canvas.
      if (e.pointerType === 'touch') {
        gesture.current = {
          type: 'pan',
          pointerId: e.pointerId,
          start: p,
          startVp: getViewport(layoutId),
        };
        el.setPointerCapture(e.pointerId);
        return;
      }
      const additive = e.shiftKey || e.metaKey || e.ctrlKey;
      gesture.current = {
        type: 'marquee',
        pointerId: e.pointerId,
        startWorld: screenToWorld(p, getViewport(layoutId)),
        startScreen: p,
        additive,
        base: additive ? store.selection.slice() : [],
        moved: false,
      };
      el.setPointerCapture(e.pointerId);
    };

    let rafPending: number | null = null;
    let lastMove: PointerEvent | null = null;

    const processMove = () => {
      rafPending = null;
      const e = lastMove;
      if (!e) return;
      const p = localPoint(el, e);
      const g = gesture.current;

      if (g.type === 'none' && e.pointerType === 'mouse') {
        const layout = getActiveLayout();
        if (layout) {
          const cell = worldToCell(screenToWorld(p, getViewport(layoutId)));
          const inGrid = rectInBounds({ ...cell, w: 1, d: 1 }, layout.grid);
          useViewStore.getState().setHoverCell(inGrid ? cell : null);
        }
        return;
      }

      switch (g.type) {
        case 'pinch': {
          const pts = [...touches.current.values()];
          if (pts.length < 2) return;
          const [a, b] = pts as [Point, Point];
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          const zoom = clampZoom((g.startVp.zoom * distance(a, b)) / g.startDist);
          const world = screenToWorld(g.startMid, g.startVp);
          setVp({ zoom, x: mid.x - world.x * zoom, y: mid.y - world.y * zoom });
          return;
        }
        case 'pan': {
          el.dataset.interacting = 'true';
          setVp({
            ...g.startVp,
            x: g.startVp.x + p.x - g.start.x,
            y: g.startVp.y + p.y - g.start.y,
          });
          return;
        }
        case 'pending-bin': {
          if (distance(p, g.start) >= (g.touch ? TOUCH_DRAG_THRESHOLD : DRAG_THRESHOLD))
            beginDrag(g, p);
          return;
        }
        case 'drag-bins': {
          updateDrag(g, p);
          updateEdgePan(p);
          return;
        }
        case 'marquee': {
          if (!g.moved && distance(p, g.startScreen) < DRAG_THRESHOLD) return;
          g.moved = true;
          updateMarquee(g, p);
          updateEdgePan(p);
          return;
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, localPoint(el, e));
      lastMove = e;
      // Coalesce to one update per frame.
      if (rafPending === null) rafPending = requestAnimationFrame(processMove);
    };

    const onPointerUp = (e: PointerEvent) => {
      touches.current.delete(e.pointerId);
      if (rafPending !== null) {
        cancelAnimationFrame(rafPending);
        processMove();
      }
      const g = gesture.current;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);

      if (g.type === 'pinch') {
        if (touches.current.size < 2) endGesture();
        return;
      }
      if ('pointerId' in g && g.pointerId !== e.pointerId) return;

      switch (g.type) {
        case 'pending-bin': {
          // A click (no drag) on an already-selected bin selects just that bin.
          if (g.wasSelected && !g.additive) useLayoutStore.getState().select([g.binId]);
          break;
        }
        case 'drag-bins': {
          const current = useInteractionStore.getState().interaction;
          const valid = current.kind === 'drag-bins' ? current.valid : false;
          if (valid) moveBinsBy(g.ids, g.cells.x, g.cells.y);
          else if (current.kind === 'drag-bins' && current.reason) toast.warning(current.reason);
          break;
        }
        case 'marquee': {
          if (!g.moved && !g.additive) useLayoutStore.getState().clearSelection();
          break;
        }
      }
      endGesture();
    };

    const onPointerCancel = (e: PointerEvent) => {
      touches.current.delete(e.pointerId);
      cancelGesture();
    };

    const onPointerLeave = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && gesture.current.type === 'none') {
        useViewStore.getState().setHoverCell(null);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const vp = getViewport(layoutId);
      const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
      if (e.ctrlKey || e.metaKey) {
        // Trackpad pinch arrives as ctrl+wheel with small deltas.
        const factor = Math.exp(-e.deltaY * scale * 0.0025);
        setVp(zoomAt(vp, localPoint(el, e), factor));
      } else {
        let dx = e.deltaX * scale;
        let dy = e.deltaY * scale;
        if (e.shiftKey && dx === 0) {
          dx = dy;
          dy = 0;
        }
        setVp({ ...vp, x: vp.x - dx, y: vp.y - dy });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && gesture.current.type !== 'none') {
        e.preventDefault();
        e.stopPropagation();
        cancelGesture();
        return;
      }
      if (e.code === 'Space' && !e.repeat) {
        const t = e.target as HTMLElement | null;
        if (t && (t === el || !['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(t.tagName))) {
          spaceHeld.current = true;
          el.dataset.space = 'true';
          if (t === el) e.preventDefault();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeld.current = false;
        delete el.dataset.space;
      }
    };

    const onBlur = () => {
      spaceHeld.current = false;
      delete el.dataset.space;
    };

    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', onPointerCancel);
    el.addEventListener('pointerleave', onPointerLeave);
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      cancelGesture();
      if (rafPending !== null) cancelAnimationFrame(rafPending);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerCancel);
      el.removeEventListener('pointerleave', onPointerLeave);
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [ref, layoutId]);
}
