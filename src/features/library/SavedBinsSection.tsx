import { Box, PencilRuler } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Section } from '@/components/ui/Section';
import { binColorVar } from '@/config/palette';
import { describeBinParams } from '@/lib/bin-generator/params';
import { designBinOptions, placeDesign } from '@/features/designer/designActions';
import { consumeSuppressedClick, startLibraryDrag } from '@/features/library/libraryDrag';
import { designDisplayName, useDesignStore } from '@/state/designStore';
import { usePrefsStore } from '@/state/prefsStore';

/** Saved bin designs in the library: click or drag to place, or open the designer. */
export function SavedBinsSection({ onAdd }: { onAdd?: () => void }) {
  const designs = useDesignStore((s) => s.designs);
  const openDesign = useDesignStore((s) => s.openDesign);
  const setPrefs = usePrefsStore((s) => s.setPrefs);
  const toDesigner = () => setPrefs({ workspace: 'designer' });

  return (
    <Section
      title="My bins"
      actions={
        <Button variant="ghost" size="xs" icon={<PencilRuler size={12} />} onClick={toDesigner}>
          Designer
        </Button>
      }
    >
      {designs.length === 0 ? (
        <div className="flex items-start gap-2 rounded-[6px] border border-dashed border-line-strong px-2.5 py-2">
          <Box size={15} className="mt-0.5 shrink-0 text-fg-3" aria-hidden="true" />
          <p className="text-[11.5px] leading-snug text-fg-3">
            Design bins with compartments, scoops, labels and magnet holes, then save them here and
            download print files.{' '}
            <button
              type="button"
              className="font-medium text-accent-text hover:underline"
              onClick={toDesigner}
            >
              Open the bin designer
            </button>
          </p>
        </div>
      ) : (
        <ul className="-mx-1 space-y-0.5" aria-label="Saved bins">
          {designs.map((d) => {
            const name = designDisplayName(d);
            const size = { w: d.params.gridX, d: d.params.gridY };
            return (
              <li key={d.id} className="group flex items-center gap-1">
                <button
                  type="button"
                  onPointerDown={(e) => startLibraryDrag(e, size, designBinOptions(d), name)}
                  onClick={() => {
                    if (consumeSuppressedClick()) return;
                    if (placeDesign(d)) onAdd?.();
                  }}
                  aria-label={`Add ${name}`}
                  title="Click to add, or drag onto the grid"
                  className="flex min-w-0 flex-1 cursor-grab items-center gap-2 rounded-[6px] px-1.5 py-1.5 text-left hover:bg-accent-soft active:cursor-grabbing"
                >
                  <span
                    className="h-7 w-1.5 shrink-0 rounded-full"
                    style={{ background: binColorVar(d.color) }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-medium text-fg">{name}</span>
                    <span className="block truncate text-[11px] text-fg-3">
                      {describeBinParams(d.params)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Edit ${name} in the bin designer`}
                  title="Edit in the bin designer"
                  className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-[5px] text-fg-3 group-focus-within:flex group-hover:flex hover:bg-surface-3 hover:text-fg"
                  onClick={() => {
                    openDesign(d.id);
                    toDesigner();
                  }}
                >
                  <PencilRuler size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
