import { LayoutTemplate, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { TEMPLATES } from '@/data/templates';
import { addBin, createLayoutFromTemplate } from '@/state/commands';
import { useInteractionStore } from '@/state/interactionStore';
import { usePrefsStore } from '@/state/prefsStore';

/** Shown over the empty grid of a layout without bins. */
export function CanvasEmptyState() {
  const recent = usePrefsStore((s) => s.recentSizes[0]);
  // Get out of the way while a size is being dragged in from the library.
  const placing = useInteractionStore((s) => s.interaction.kind === 'place-new');
  const size = recent ?? { w: 2, d: 2 };
  if (placing) return null;
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
      <div
        data-canvas-ui
        className="pointer-events-auto flex max-w-[340px] flex-col items-center rounded-[10px] border border-line bg-surface/95 px-6 py-5 text-center shadow-md backdrop-blur-sm"
      >
        <div className="mb-3 grid grid-cols-3 gap-[3px] opacity-80" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <span
              key={i}
              className={
                i === 0
                  ? 'col-span-2 h-4 rounded-[3px] border border-accent bg-accent-soft'
                  : 'h-4 w-5 rounded-[3px] border border-line-strong bg-surface-2'
              }
            />
          ))}
        </div>
        <h2 className="text-[14px] font-semibold text-fg">No bins yet</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-fg-3">
          Add your first Gridfinity bin to start designing your organizer — or drag a size from the
          library onto the grid.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <Button
            variant="primary"
            size="md"
            icon={<Plus size={15} />}
            onClick={() => addBin(size)}
          >
            Add {size.w}×{size.d} bin
          </Button>
          <Button
            size="md"
            icon={<LayoutTemplate size={15} />}
            onClick={() => createLayoutFromTemplate(TEMPLATES[0]!.build())}
          >
            Open an example
          </Button>
        </div>
      </div>
    </div>
  );
}
