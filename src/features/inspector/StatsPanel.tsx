import { AlertTriangle } from 'lucide-react';
import { Section, Stat } from '@/components/ui/Section';
import {
  describeGridExtent,
  describeHeightUnits,
  formatLength,
  formatPercent,
} from '@/lib/gridfinity/measurement';
import { useLayoutStats } from '@/hooks/useLayoutStats';
import { useLayoutStore } from '@/state/layoutStore';
import { useActiveLayout } from '@/state/layoutStore';
import { useMeasurementPrefs } from '@/state/prefsStore';

/** Live layout statistics. */
export function StatsPanel({ collapsible = true }: { collapsible?: boolean }) {
  const layout = useActiveLayout();
  const stats = useLayoutStats();
  const prefs = useMeasurementPrefs();
  const select = useLayoutStore((s) => s.select);
  if (!layout || !stats) return null;
  const pct = Math.round(stats.utilization * 1000) / 10;

  return (
    <Section title="Statistics" collapsible={collapsible} className="border-t border-line">
      <div className="mb-2.5">
        <div className="mb-1 flex items-baseline justify-between">
          <span className="text-[12px] text-fg-3">Utilization</span>
          <span className="text-[15px] font-semibold text-fg tabular">
            {formatPercent(stats.utilization)}
          </span>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-surface-3"
          role="progressbar"
          aria-label="Grid utilization"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-300"
            style={{ width: `${Math.min(100, pct)}%` }}
          />
        </div>
      </div>
      <dl>
        <Stat label="Bins" value={stats.binCount} />
        <Stat label="Occupied cells" value={stats.occupiedCells} sub={`/ ${stats.totalCells}`} />
        <Stat label="Empty cells" value={stats.emptyCells} />
        <Stat label="Overall width" value={describeGridExtent(layout.grid.cols, prefs)} />
        <Stat label="Overall depth" value={describeGridExtent(layout.grid.rows, prefs)} />
        <Stat
          label="Tallest bin"
          value={stats.maxHeightUnits > 0 ? describeHeightUnits(stats.maxHeightUnits, prefs) : '—'}
        />
        <Stat
          label="Overall height"
          value={formatLength(stats.overallHeightMm, prefs.lengthUnit)}
          sub="incl. baseplate & lip"
        />
      </dl>
      {stats.conflictIds.size > 0 && (
        <button
          type="button"
          onClick={() => select([...stats.conflictIds])}
          className="mt-2 flex w-full items-center gap-2 rounded-[5px] border border-danger/30 bg-danger-soft px-2 py-1.5 text-left text-[12px] text-danger hover:border-danger/60"
        >
          <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
          <span>
            {stats.conflictIds.size}{' '}
            {stats.conflictIds.size === 1 ? 'bin overlaps' : 'bins overlap'} or sit outside the
            grid. <span className="underline">Select them</span>
          </span>
        </button>
      )}
    </Section>
  );
}
