import { useMemo } from 'react';
import { binWorldRect, worldToScreen } from '@/lib/canvas/coords';
import { boundsOf } from '@/lib/geometry/rect';
import { describeBinExtent } from '@/lib/gridfinity/measurement';
import { useInteractionStore } from '@/state/interactionStore';
import { useLayoutStore } from '@/state/layoutStore';
import { useMeasurementPrefs, usePrefsStore } from '@/state/prefsStore';
import { useViewport } from '@/state/viewStore';
import type { Layout } from '@/types/layout';

const OFFSET = 16;

/**
 * Screen-space dimension annotations around the selection (or the group being
 * dragged): overall width and depth in grid units and/or physical units, and
 * the grid position while dragging. Drawn in screen space so labels stay
 * readable at any zoom.
 */
export function DimensionOverlay({ layout }: { layout: Layout }) {
  const show = usePrefsStore((s) => s.showDimensions);
  const prefs = useMeasurementPrefs();
  const vp = useViewport(layout.id);
  const selection = useLayoutStore((s) => s.selection);
  const interaction = useInteractionStore((s) => s.interaction);

  const dragging = interaction.kind === 'drag-bins' ? interaction : null;
  const ids = dragging ? dragging.ids : selection;

  const bounds = useMemo(() => {
    if (ids.length === 0) return null;
    const set = new Set(ids);
    return boundsOf(layout.bins.filter((b) => set.has(b.id)));
  }, [ids, layout.bins]);

  if (!show || !bounds) return null;
  const b = dragging
    ? { ...bounds, x: bounds.x + dragging.cells.x, y: bounds.y + dragging.cells.y }
    : bounds;
  const r = binWorldRect(b);
  const tl = worldToScreen({ x: r.left, y: r.top }, vp);
  const br = worldToScreen({ x: r.left + r.width, y: r.top + r.height }, vp);
  const w = br.x - tl.x;
  const h = br.y - tl.y;
  // Hide annotations when the selection is too small on screen to label.
  if (w < 18 || h < 18) return null;

  const topY = tl.y - OFFSET;
  const leftX = tl.x - OFFSET;
  const widthLabel = describeBinExtent(b.w, prefs);
  const depthLabel = describeBinExtent(b.d, prefs);
  const invalid = dragging ? !dragging.valid : false;
  const color = invalid ? 'var(--danger-solid)' : 'var(--accent)';

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <svg className="absolute inset-0 h-full w-full overflow-visible">
        <g stroke={color} strokeWidth={1} shapeRendering="crispEdges">
          {/* width */}
          <line x1={tl.x} y1={topY} x2={br.x} y2={topY} />
          <line x1={tl.x} y1={topY - 4} x2={tl.x} y2={topY + 4} />
          <line x1={br.x} y1={topY - 4} x2={br.x} y2={topY + 4} />
          <line
            x1={tl.x}
            y1={topY + 4}
            x2={tl.x}
            y2={tl.y - 2}
            strokeDasharray="2 2"
            opacity={0.5}
          />
          <line
            x1={br.x}
            y1={topY + 4}
            x2={br.x}
            y2={tl.y - 2}
            strokeDasharray="2 2"
            opacity={0.5}
          />
          {/* depth */}
          <line x1={leftX} y1={tl.y} x2={leftX} y2={br.y} />
          <line x1={leftX - 4} y1={tl.y} x2={leftX + 4} y2={tl.y} />
          <line x1={leftX - 4} y1={br.y} x2={leftX + 4} y2={br.y} />
          <line
            x1={leftX + 4}
            y1={tl.y}
            x2={tl.x - 2}
            y2={tl.y}
            strokeDasharray="2 2"
            opacity={0.5}
          />
          <line
            x1={leftX + 4}
            y1={br.y}
            x2={tl.x - 2}
            y2={br.y}
            strokeDasharray="2 2"
            opacity={0.5}
          />
        </g>
      </svg>
      <Label x={(tl.x + br.x) / 2} y={topY} color={color}>
        {widthLabel}
      </Label>
      <Label x={leftX} y={(tl.y + br.y) / 2} color={color} vertical>
        {depthLabel}
      </Label>
      {dragging && (
        <Label x={br.x} y={br.y + 14} color={color} align="end">
          {invalid && dragging.reason ? 'Blocked' : `X ${b.x} · Y ${b.y}`}
        </Label>
      )}
    </div>
  );
}

function Label({
  x,
  y,
  color,
  children,
  vertical,
  align = 'center',
}: {
  x: number;
  y: number;
  color: string;
  children: string;
  vertical?: boolean;
  align?: 'center' | 'end';
}) {
  return (
    <div
      className="absolute rounded-[4px] px-1.5 py-[1px] text-[11px] leading-[16px] font-medium whitespace-nowrap text-white shadow-sm tabular"
      style={{
        left: x,
        top: y,
        background: color,
        transform: vertical
          ? 'translate(-50%, -50%) rotate(-90deg)'
          : align === 'end'
            ? 'translate(-100%, -50%)'
            : 'translate(-50%, -50%)',
      }}
    >
      {children}
    </div>
  );
}
