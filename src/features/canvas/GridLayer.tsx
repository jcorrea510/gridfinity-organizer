import { memo, useId } from 'react';
import { GRIDFINITY_SPEC } from '@/config/gridfinity';
import { CELL_PX, gridToWorld, mmToWorld } from '@/lib/canvas/coords';
import { baseplateSizeMm } from '@/lib/gridfinity/dimensions';
import { formatLength, type LengthUnit } from '@/lib/gridfinity/measurement';
import type { DrawerDimensions, GridSize } from '@/types/layout';

interface GridLayerProps {
  grid: GridSize;
  showGrid: boolean;
  drawer: DrawerDimensions | null;
  lengthUnit: LengthUnit;
}

/**
 * The baseplate: one socket per 42 mm cell, drawn with an SVG pattern so the
 * cost is constant regardless of grid size. Socket geometry is taken from the
 * spec (outer corner radius 4 mm, 2.85 mm chamfer inset).
 */
export const GridLayer = memo(function GridLayer({
  grid,
  showGrid,
  drawer,
  lengthUnit,
}: GridLayerProps) {
  // Sanitised so it is safe inside url(#…).
  const patternId = `grid-socket-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const width = gridToWorld(grid.cols);
  const height = gridToWorld(grid.rows);
  const plateRadius = mmToWorld(GRIDFINITY_SPEC.baseplateCornerRadiusMm);
  const chamferInset = mmToWorld(
    GRIDFINITY_SPEC.baseplateProfile.topChamferMm +
      GRIDFINITY_SPEC.baseplateProfile.bottomChamferMm,
  );
  const socketInset = 0.75;
  const socketRadius = Math.max(1, plateRadius - socketInset);
  const innerRadius = Math.max(1, plateRadius - chamferInset);

  // Drawer outline, centred around the baseplate.
  let drawerRect: { x: number; y: number; w: number; h: number; overflow: boolean } | null = null;
  if (drawer) {
    const plate = baseplateSizeMm(grid);
    const w = mmToWorld(drawer.widthMm);
    const h = mmToWorld(drawer.depthMm);
    drawerRect = {
      x: (width - w) / 2,
      y: (height - h) / 2,
      w,
      h,
      overflow: drawer.widthMm < plate.widthMm || drawer.depthMm < plate.depthMm,
    };
  }

  const pad = 24;
  const minX = Math.min(0, drawerRect?.x ?? 0) - pad;
  const minY = Math.min(0, drawerRect?.y ?? 0) - pad;
  const maxX = Math.max(width, drawerRect ? drawerRect.x + drawerRect.w : 0) + pad;
  const maxY = Math.max(height, drawerRect ? drawerRect.y + drawerRect.h : 0) + pad;

  return (
    <svg
      className="pointer-events-none absolute overflow-visible"
      style={{ left: minX, top: minY, width: maxX - minX, height: maxY - minY }}
      viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
      aria-hidden="true"
    >
      <defs>
        <pattern id={patternId} width={CELL_PX} height={CELL_PX} patternUnits="userSpaceOnUse">
          <rect
            x={socketInset}
            y={socketInset}
            width={CELL_PX - socketInset * 2}
            height={CELL_PX - socketInset * 2}
            rx={socketRadius}
            fill="var(--socket)"
            stroke="var(--socket-edge)"
            strokeWidth={0.75}
          />
          <rect
            x={chamferInset}
            y={chamferInset}
            width={CELL_PX - chamferInset * 2}
            height={CELL_PX - chamferInset * 2}
            rx={innerRadius}
            fill="var(--socket-inner)"
          />
        </pattern>
      </defs>

      {drawerRect && (
        <g>
          <rect
            x={drawerRect.x}
            y={drawerRect.y}
            width={drawerRect.w}
            height={drawerRect.h}
            rx={4}
            fill="none"
            stroke={drawerRect.overflow ? 'var(--danger)' : 'var(--text-3)'}
            strokeWidth={1.25}
            strokeDasharray="6 5"
            vectorEffect="non-scaling-stroke"
          />
          <text
            x={drawerRect.x + 6}
            y={drawerRect.y - 7}
            fontSize={11}
            fill={drawerRect.overflow ? 'var(--danger)' : 'var(--text-3)'}
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            Drawer {formatLength(drawer!.widthMm, lengthUnit)} ×{' '}
            {formatLength(drawer!.depthMm, lengthUnit)}
            {drawerRect.overflow ? ' — too small for this grid' : ''}
          </text>
        </g>
      )}

      <rect
        x={0}
        y={0}
        width={width}
        height={height}
        rx={plateRadius}
        fill="var(--plate)"
        stroke="var(--plate-edge)"
        strokeWidth={1}
      />
      {showGrid && (
        <rect
          x={0}
          y={0}
          width={width}
          height={height}
          rx={plateRadius}
          fill={`url(#${patternId})`}
        />
      )}
    </svg>
  );
});
