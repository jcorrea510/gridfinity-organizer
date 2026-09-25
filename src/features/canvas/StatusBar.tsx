import { AlertTriangle, MousePointer2 } from 'lucide-react';
import { summarizeSelection } from '@/lib/layout/stats';
import { describeBinFootprint, describeGridFootprint } from '@/lib/gridfinity/measurement';
import { useLayoutStats } from '@/hooks/useLayoutStats';
import { useActiveLayout, useLayoutStore } from '@/state/layoutStore';
import { useMeasurementPrefs } from '@/state/prefsStore';
import { useViewStore } from '@/state/viewStore';
import { useMemo } from 'react';

/** Bottom bar: pointer coordinates, selection summary, layout footprint. */
export function StatusBar() {
  const layout = useActiveLayout();
  const hover = useViewStore((s) => s.hoverCell);
  const selection = useLayoutStore((s) => s.selection);
  const prefs = useMeasurementPrefs();
  const stats = useLayoutStats();
  const summary = useMemo(
    () => (layout && selection.length > 0 ? summarizeSelection(layout, new Set(selection)) : null),
    [layout, selection],
  );
  if (!layout || !stats) return null;
  const conflicts = stats.conflictIds.size;

  return (
    <div className="flex h-7 shrink-0 items-center gap-4 border-t border-line bg-surface px-3 text-[11.5px] text-fg-3 tabular">
      <span className="flex w-[92px] items-center gap-1.5" aria-label="Pointer position">
        <MousePointer2 size={12} aria-hidden="true" />
        {hover ? (
          <span>
            X <span className="text-fg-2">{hover.x}</span> · Y{' '}
            <span className="text-fg-2">{hover.y}</span>
          </span>
        ) : (
          <span>—</span>
        )}
      </span>
      {summary && summary.bounds ? (
        <span className="truncate">
          <span className="text-fg-2">{summary.count} selected</span>
          {' · '}
          {describeBinFootprint(summary.bounds.w, summary.bounds.d, prefs)}
          {summary.count === 1 && ` · at ${summary.bounds.x}, ${summary.bounds.y}`}
        </span>
      ) : (
        <span className="truncate">
          {stats.binCount} {stats.binCount === 1 ? 'bin' : 'bins'} · {stats.occupiedCells}/
          {stats.totalCells} cells
        </span>
      )}
      {conflicts > 0 && (
        <span className="flex items-center gap-1 text-danger">
          <AlertTriangle size={12} aria-hidden="true" />
          {conflicts} overlapping
        </span>
      )}
      <span className="ml-auto truncate">
        Grid {describeGridFootprint(layout.grid.cols, layout.grid.rows, prefs)}
      </span>
    </div>
  );
}
