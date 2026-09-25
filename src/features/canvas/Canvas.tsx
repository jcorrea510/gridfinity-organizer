import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CELL_PX, cellsWorldRect, screenToWorld, worldToCell } from '@/lib/canvas/coords';
import { rectInBounds } from '@/lib/geometry/rect';
import { registerCanvasElement } from '@/features/canvas/canvasRegistry';
import { CanvasEmptyState } from '@/features/canvas/CanvasEmptyState';
import { DimensionOverlay } from '@/features/canvas/DimensionOverlay';
import { GridLayer } from '@/features/canvas/GridLayer';
import { BinsLayer, InteractionLayer } from '@/features/canvas/layers';
import { useCanvasInteractions } from '@/features/canvas/useCanvasInteractions';
import { cycleSelection, fitView } from '@/state/commands';
import { useInteractionStore } from '@/state/interactionStore';
import { useLayoutStore } from '@/state/layoutStore';
import { usePrefsStore } from '@/state/prefsStore';
import { useUiStore } from '@/state/uiStore';
import { getViewport, useViewport, useViewStore } from '@/state/viewStore';
import type { Layout } from '@/types/layout';

/** `value`, but only after it has stopped changing for `delay` ms. */
function useSettledValue<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (Object.is(value, settled)) return;
    const t = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(t);
  }, [value, settled, delay]);
  return settled;
}

/**
 * Applies the pan/zoom transform to world space. Only this component
 * re-renders while panning/zooming; its children are stable elements, so the
 * (potentially hundreds of) bins below are not re-rendered.
 *
 * Zoom-dependent styling (level of detail, label scale, outline widths) is
 * derived from the *settled* zoom: during a zoom gesture only the transform
 * changes — a cheap compositor operation — and bins are restyled and
 * re-rasterised once, crisply, when the gesture ends.
 */
function World({ layoutId, children }: { layoutId: string; children: ReactNode }) {
  const vp = useViewport(layoutId);
  const zoom = useSettledValue(vp.zoom, 150);
  const zooming = zoom !== vp.zoom;
  const lod = zoom < 0.4 ? 0 : zoom < 0.7 ? 1 : 2;
  const textScale = Math.round(Math.min(1.12, Math.max(0.9, 1 / zoom)) * 20) / 20;
  const invZoom = Math.round((1 / zoom) * 100) / 100;

  // Keep the dotted background aligned with the grid.
  useLayoutEffect(() => {
    const el = document.getElementById('canvas-viewport');
    if (!el) return;
    let spacing = CELL_PX * vp.zoom;
    while (spacing < 14) spacing *= 2;
    el.style.backgroundSize = `${spacing}px ${spacing}px`;
    el.style.backgroundPosition = `${vp.x - spacing / 2}px ${vp.y - spacing / 2}px`;
  }, [vp]);

  return (
    <div
      className="world"
      data-lod={lod}
      data-interacting={zooming}
      style={
        {
          transform: `translate3d(${vp.x}px, ${vp.y}px, 0) scale(${vp.zoom})`,
          '--inv-zoom': invZoom,
          '--ts': textScale,
        } as React.CSSProperties
      }
    >
      {children}
    </div>
  );
}

/** Faint outline of the cell under the pointer. */
function HoverCell() {
  const hover = useViewStore((s) => s.hoverCell);
  const idle = useInteractionStore((s) => s.interaction.kind === 'idle');
  if (!hover || !idle) return null;
  const r = cellsWorldRect({ x: hover.x, y: hover.y, w: 1, d: 1 });
  return (
    <div
      className="pointer-events-none absolute top-0 left-0 rounded-[6px] border border-dashed border-[var(--text-3)] opacity-40"
      style={{ transform: `translate(${r.left}px, ${r.top}px)`, width: r.width, height: r.height }}
    />
  );
}

export function Canvas({
  layout,
  className,
  style,
}: {
  layout: Layout;
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [panning, setPanning] = useState(false);
  const showGrid = usePrefsStore((s) => s.showGrid);
  const lengthUnit = usePrefsStore((s) => s.lengthUnit);
  const hasViewport = useViewStore((s) => s.viewports[layout.id] !== undefined);
  const canvasSize = useViewStore((s) => s.canvasSize);
  const activeDescendant = useLayoutStore((s) => s.selection[s.selection.length - 1]);

  useCanvasInteractions(ref, layout.id, setPanning);

  // Register for library drag-and-drop and track size.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    registerCanvasElement(el);
    const update = () =>
      useViewStore.getState().setCanvasSize({ width: el.clientWidth, height: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      ro.disconnect();
      registerCanvasElement(null);
    };
  }, []);

  // First time a layout is shown: fit it to the screen.
  useEffect(() => {
    if (!hasViewport && canvasSize.width > 0 && canvasSize.height > 0) fitView();
  }, [hasViewport, canvasSize.width, canvasSize.height, layout.id]);

  const onContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const world = screenToWorld(
        { x: e.clientX - r.left, y: e.clientY - r.top },
        getViewport(layout.id),
      );
      const cell = worldToCell(world);
      const binEl = (e.target as Element).closest<HTMLElement>('[data-bin-id]');
      const binId = binEl?.dataset.binId ?? null;
      const store = useLayoutStore.getState();
      if (binId && !store.selection.includes(binId)) store.select([binId]);
      useUiStore.getState().openContextMenu({
        position: { x: e.clientX, y: e.clientY },
        cell: rectInBounds({ ...cell, w: 1, d: 1 }, layout.grid) ? cell : null,
        binId,
      });
    },
    [layout.id, layout.grid],
  );

  const onDoubleClick = useCallback((e: React.MouseEvent) => {
    const binEl = (e.target as Element).closest<HTMLElement>('[data-bin-id]');
    if (!binEl) return;
    useLayoutStore.getState().select([binEl.dataset.binId!]);
    useUiStore.getState().requestFocus('bin-name');
  }, []);

  return (
    <div
      id="canvas-viewport"
      ref={ref}
      tabIndex={0}
      role="application"
      aria-roledescription="layout canvas"
      aria-label={`${layout.name} — ${layout.grid.cols} by ${layout.grid.rows} grid with ${layout.bins.length} bins`}
      aria-describedby="canvas-help"
      aria-activedescendant={activeDescendant ? `bin-${activeDescendant}` : undefined}
      data-panning={panning}
      className={`canvas-viewport absolute overflow-hidden outline-none ${className ?? ''}`}
      // Show the focus ring only when the canvas was reached with the keyboard
      // (holding Shift while clicking would otherwise count as keyboard use).
      onPointerDown={(e) => (e.currentTarget.dataset.pointerFocus = 'true')}
      onBlur={(e) => delete e.currentTarget.dataset.pointerFocus}
      style={style}
      onContextMenu={onContextMenu}
      onDoubleClick={onDoubleClick}
      onKeyDown={(e) => {
        if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey) {
          if (cycleSelection(e.shiftKey ? -1 : 1)) e.preventDefault();
        }
      }}
    >
      <p id="canvas-help" className="sr-only">
        Press Tab to move between bins. Arrow keys move the selected bins, Shift plus arrow keys
        move them faster. Delete removes them, R rotates them. Press question mark for all
        shortcuts.
      </p>
      <World layoutId={layout.id}>
        <GridLayer
          grid={layout.grid}
          showGrid={showGrid}
          drawer={layout.settings.drawer}
          lengthUnit={lengthUnit}
        />
        <HoverCell />
        <BinsLayer layout={layout} />
        <InteractionLayer layout={layout} />
      </World>
      <DimensionOverlay layout={layout} />
      {layout.bins.length === 0 && <CanvasEmptyState />}
    </div>
  );
}
