import { memo, useMemo } from 'react';
import { binWorldRect, cellsWorldRect, type WorldRect } from '@/lib/canvas/coords';
import { binMatchesFilter, isFilterActive } from '@/lib/layout/search';
import { getLayoutStats } from '@/hooks/useLayoutStats';
import { BinView } from '@/features/canvas/BinView';
import { useInteractionStore } from '@/state/interactionStore';
import { useLayoutStore } from '@/state/layoutStore';
import { useViewStore } from '@/state/viewStore';
import type { Bin, Layout } from '@/types/layout';

const EMPTY_SET: ReadonlySet<string> = new Set();

/** Ids of bins currently being dragged (their originals render as ghosts). */
function useDraggingIds(): ReadonlySet<string> {
  const ids = useInteractionStore((s) =>
    s.interaction.kind === 'drag-bins' ? s.interaction.ids : null,
  );
  return useMemo(() => (ids ? new Set(ids) : EMPTY_SET), [ids]);
}

/** All bins of the layout. Each BinView is memoised, so only changed bins re-render. */
export const BinsLayer = memo(function BinsLayer({ layout }: { layout: Layout }) {
  const selection = useLayoutStore((s) => s.selection);
  const filter = useViewStore((s) => s.filter);
  const dragging = useDraggingIds();
  const selected = useMemo(() => new Set(selection), [selection]);
  const conflicts = getLayoutStats(layout).conflictIds;
  const filtering = isFilterActive(filter);

  return (
    <div className="absolute top-0 left-0">
      {layout.bins.map((bin) => (
        <BinView
          key={bin.id}
          bin={bin}
          selected={selected.has(bin.id)}
          conflict={conflicts.has(bin.id)}
          dimmed={filtering && !binMatchesFilter(bin, filter)}
          ghost={dragging.has(bin.id)}
        />
      ))}
    </div>
  );
});

/**
 * Transient drag feedback: the dragged bins following the pointer, and the
 * snapped drop target (accent when valid, red when blocked). Also renders the
 * target for a bin being dragged in from the library, and the marquee.
 */
export function InteractionLayer({ layout }: { layout: Layout }) {
  const interaction = useInteractionStore((s) => s.interaction);
  const dragIds = interaction.kind === 'drag-bins' ? interaction.ids : null;

  // Only recompute when the dragged set or the bins change, not on every move.
  const draggedBins = useMemo<Bin[]>(() => {
    if (!dragIds) return [];
    const ids = new Set(dragIds);
    return layout.bins.filter((b) => ids.has(b.id));
  }, [dragIds, layout.bins]);

  if (interaction.kind === 'drag-bins') {
    const snap = layout.settings.snapToGrid;
    const cell = cellsWorldRect({ x: interaction.cells.x, y: interaction.cells.y, w: 0, d: 0 });
    const dx = snap ? cell.left : interaction.world.x;
    const dy = snap ? cell.top : interaction.world.y;
    return (
      <>
        {draggedBins.map((b) => (
          <DropTarget
            key={`t-${b.id}`}
            rect={binWorldRect({
              ...b,
              x: b.x + interaction.cells.x,
              y: b.y + interaction.cells.y,
            })}
            invalid={!interaction.valid}
          />
        ))}
        <div
          className="drag-group"
          data-snap={snap}
          style={{ transform: `translate(${dx}px, ${dy}px)` }}
        >
          {draggedBins.map((b) => (
            <BinView key={b.id} bin={b} dragging invalid={!interaction.valid} />
          ))}
        </div>
      </>
    );
  }

  if (interaction.kind === 'place-new' && interaction.cell) {
    const rect = binWorldRect({
      x: interaction.cell.x,
      y: interaction.cell.y,
      w: interaction.w,
      d: interaction.d,
    });
    return <DropTarget rect={rect} invalid={!interaction.valid} />;
  }

  if (interaction.kind === 'marquee') {
    const r = interaction.rect;
    return (
      <div
        className="marquee"
        style={{
          transform: `translate(${r.left}px, ${r.top}px)`,
          width: r.width,
          height: r.height,
        }}
      />
    );
  }

  return null;
}

function DropTarget({ rect, invalid }: { rect: WorldRect; invalid: boolean }) {
  return (
    <div
      className="drop-target"
      data-invalid={invalid}
      style={{
        transform: `translate(${rect.left}px, ${rect.top}px)`,
        width: rect.width,
        height: rect.height,
      }}
    />
  );
}
