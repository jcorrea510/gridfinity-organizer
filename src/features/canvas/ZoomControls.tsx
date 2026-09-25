import { Crosshair, Maximize, Minus, Plus } from 'lucide-react';
import { IconButton } from '@/components/ui/Button';
import { Tooltip } from '@/components/ui/Tooltip';
import { MOD_LABEL } from '@/lib/utils/platform';
import { centerView, fitView, resetZoom, zoomIn, zoomOut } from '@/state/commands';
import { useViewport } from '@/state/viewStore';

/** Floating zoom controls in the corner of the canvas. */
export function ZoomControls({ layoutId }: { layoutId: string }) {
  const { zoom } = useViewport(layoutId);
  return (
    <div
      className="flex items-center gap-0.5 rounded-[7px] border border-line bg-surface/95 p-0.5 shadow-md backdrop-blur-sm"
      role="toolbar"
      aria-label="Zoom"
    >
      <IconButton
        label="Zoom out"
        shortcut="−"
        icon={<Minus size={14} />}
        onClick={zoomOut}
        tooltipSide="top"
      />
      <Tooltip content="Reset zoom to 100%" shortcut={`${MOD_LABEL} 0`} side="top">
        <button
          type="button"
          onClick={resetZoom}
          aria-label={`Zoom ${Math.round(zoom * 100)} percent. Reset to 100 percent`}
          className="h-7 min-w-[48px] rounded-[5px] px-1 text-[12px] font-medium text-fg-2 tabular hover:bg-surface-3 hover:text-fg"
        >
          {Math.round(zoom * 100)}%
        </button>
      </Tooltip>
      <IconButton
        label="Zoom in"
        shortcut="+"
        icon={<Plus size={14} />}
        onClick={zoomIn}
        tooltipSide="top"
      />
      <div className="mx-0.5 h-4 w-px bg-line" />
      <IconButton
        label="Center layout"
        icon={<Crosshair size={14} />}
        onClick={centerView}
        tooltipSide="top"
      />
      <IconButton
        label="Fit layout to screen"
        shortcut="⇧ 1"
        icon={<Maximize size={14} />}
        onClick={fitView}
        tooltipSide="top"
      />
    </div>
  );
}
