import { useEffect, useMemo, useRef } from 'react';
import { CELL_PX, gridToWorld } from '@/lib/canvas/coords';
import { gridSpanMm } from '@/lib/gridfinity/dimensions';
import { boundsOf } from '@/lib/geometry/rect';
import { convertLength, formatNumber } from '@/lib/gridfinity/measurement';
import { useResolvedTheme } from '@/hooks/useTheme';
import { useInteractionStore } from '@/state/interactionStore';
import { useLayoutStore } from '@/state/layoutStore';
import { useMeasurementPrefs } from '@/state/prefsStore';
import { useViewport, useViewStore } from '@/state/viewStore';
import type { Layout } from '@/types/layout';

export const RULER_SIZE = 20;
const LABEL_STEPS = [1, 2, 5, 10, 20, 25, 50];

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
}

interface RulerColors {
  bg: string;
  text: string;
  tick: string;
  border: string;
  accent: string;
  accentSoft: string;
  hover: string;
}

interface RulerSpec {
  length: number;
  horizontal: boolean;
  count: number;
  offset: number;
  zoom: number;
  step: number;
  band: { start: number; end: number } | null;
  hoverIndex: number | null;
  colors: RulerColors;
  label: (i: number) => string;
}

function drawRuler(canvas: HTMLCanvasElement | null, spec: RulerSpec): void {
  const { length, horizontal, count, offset, zoom, step, band, hoverIndex, colors, label } = spec;
  if (!canvas || length <= 0) return;
  const dpr = window.devicePixelRatio || 1;
  const cellScreen = CELL_PX * zoom;
  const w = horizontal ? length : RULER_SIZE;
  const h = horizontal ? RULER_SIZE : length;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, w, h);

  const pos = (i: number) => offset + gridToWorld(i) * zoom;
  // Grid extent
  const start = pos(0);
  const end = pos(count);
  ctx.fillStyle = colors.hover;
  if (horizontal) ctx.fillRect(start, h - 3, end - start, 3);
  else ctx.fillRect(w - 3, start, 3, end - start);

  if (hoverIndex !== null && hoverIndex >= 0 && hoverIndex < count) {
    ctx.fillStyle = colors.hover;
    const a = pos(hoverIndex);
    if (horizontal) ctx.fillRect(a, 0, cellScreen, h);
    else ctx.fillRect(0, a, w, cellScreen);
  }
  if (band) {
    ctx.fillStyle = colors.accentSoft;
    const a = pos(band.start);
    const b = pos(band.end);
    if (horizontal) ctx.fillRect(a, 0, b - a, h);
    else ctx.fillRect(0, a, w, b - a);
    ctx.fillStyle = colors.accent;
    if (horizontal) ctx.fillRect(a, h - 2, b - a, 2);
    else ctx.fillRect(w - 2, a, 2, b - a);
  }

  ctx.font = '500 10px "Inter Variable", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= count; i++) {
    const p = Math.round(pos(i)) + 0.5;
    if (p < -40 || p > length + 40) continue;
    const major = i % step === 0 || i === count;
    ctx.strokeStyle = colors.tick;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const tick = major ? 8 : 4;
    if (horizontal) {
      ctx.moveTo(p, h);
      ctx.lineTo(p, h - tick);
    } else {
      ctx.moveTo(w, p);
      ctx.lineTo(w - tick, p);
    }
    ctx.stroke();
    if (i % step === 0) {
      const inBand = band && i >= band.start && i <= band.end;
      ctx.fillStyle = inBand ? colors.accent : colors.text;
      const text = label(i);
      if (horizontal) {
        ctx.textAlign = 'left';
        ctx.fillText(text, p + 3, 8);
      } else {
        ctx.save();
        ctx.translate(8, p + 3);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'right';
        ctx.fillText(text, 0, 0);
        ctx.restore();
      }
    }
  }
  ctx.fillStyle = colors.border;
  if (horizontal) ctx.fillRect(0, h - 1, w, 1);
  else ctx.fillRect(w - 1, 0, 1, h);
}

/**
 * Top and left rulers showing grid-line indices (or millimetres), with the
 * selection extent and hovered cell highlighted. Drawn on <canvas> so panning
 * and zooming stay cheap.
 */
export function Rulers({ layout }: { layout: Layout }) {
  const topRef = useRef<HTMLCanvasElement>(null);
  const leftRef = useRef<HTMLCanvasElement>(null);
  const vp = useViewport(layout.id);
  const size = useViewStore((s) => s.canvasSize);
  const hover = useViewStore((s) => s.hoverCell);
  const selection = useLayoutStore((s) => s.selection);
  const prefs = useMeasurementPrefs();
  const theme = useResolvedTheme();

  const dragCells = useInteractionStore((s) =>
    s.interaction.kind === 'drag-bins' ? s.interaction.cells : null,
  );

  const selBounds = useMemo(() => {
    if (selection.length === 0) return null;
    const set = new Set(selection);
    const b = boundsOf(layout.bins.filter((bin) => set.has(bin.id)));
    // Follow the selection while it is being dragged.
    return b && dragCells ? { ...b, x: b.x + dragCells.x, y: b.y + dragCells.y } : b;
  }, [selection, layout.bins, dragCells]);

  useEffect(() => {
    const colors: RulerColors = {
      bg: cssVar('--ruler-bg'),
      text: cssVar('--ruler-text'),
      tick: cssVar('--ruler-tick'),
      border: cssVar('--border'),
      accent: cssVar('--accent'),
      accentSoft: cssVar('--accent-soft'),
      hover: cssVar('--surface-3'),
    };
    const cellScreen = CELL_PX * vp.zoom;
    const step = LABEL_STEPS.find((s) => s * cellScreen >= (prefs.mode === 'mm' ? 44 : 26)) ?? 100;

    const label = (i: number) =>
      prefs.mode === 'mm'
        ? formatNumber(
            convertLength(gridSpanMm(i), prefs.lengthUnit),
            prefs.lengthUnit === 'in' ? 1 : 0,
          )
        : String(i);

    const common = { zoom: vp.zoom, step, colors, label };
    drawRuler(topRef.current, {
      ...common,
      length: size.width,
      horizontal: true,
      count: layout.grid.cols,
      offset: vp.x,
      band: selBounds ? { start: selBounds.x, end: selBounds.x + selBounds.w } : null,
      hoverIndex: hover?.x ?? null,
    });
    drawRuler(leftRef.current, {
      ...common,
      length: size.height,
      horizontal: false,
      count: layout.grid.rows,
      offset: vp.y,
      band: selBounds ? { start: selBounds.y, end: selBounds.y + selBounds.d } : null,
      hoverIndex: hover?.y ?? null,
    });
  }, [vp, size, layout.grid, selBounds, hover, prefs, theme]);

  return (
    <>
      <div
        className="absolute top-0 left-0 z-10 flex items-center justify-center border-r border-b border-line bg-[var(--ruler-bg)] text-[9px] font-semibold text-fg-3"
        style={{ width: RULER_SIZE, height: RULER_SIZE }}
        aria-hidden="true"
        title={prefs.mode === 'mm' ? `Ruler in ${prefs.lengthUnit}` : 'Ruler in grid units'}
      >
        {prefs.mode === 'mm' ? prefs.lengthUnit : 'U'}
      </div>
      <canvas
        ref={topRef}
        className="absolute top-0 z-10"
        style={{ left: RULER_SIZE }}
        aria-hidden="true"
      />
      <canvas
        ref={leftRef}
        className="absolute left-0 z-10"
        style={{ top: RULER_SIZE }}
        aria-hidden="true"
      />
    </>
  );
}
