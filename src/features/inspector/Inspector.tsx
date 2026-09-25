import { BinInspector } from '@/features/inspector/BinInspector';
import { LayoutOverview } from '@/features/inspector/LayoutOverview';
import { MultiInspector } from '@/features/inspector/MultiInspector';
import { useActiveLayout, useLayoutStore } from '@/state/layoutStore';

/** Context-sensitive inspector: one bin, several bins, or the layout itself. */
export function Inspector() {
  const layout = useActiveLayout();
  const selection = useLayoutStore((s) => s.selection);
  if (!layout) return null;
  if (selection.length === 1) {
    const bin = layout.bins.find((b) => b.id === selection[0]);
    if (bin) return <BinInspector key={bin.id} layout={layout} bin={bin} />;
  }
  if (selection.length > 1)
    return <MultiInspector key={selection.join(',')} layout={layout} ids={selection} />;
  // Keyed by name so an external rename resets the local name draft.
  return <LayoutOverview key={`${layout.id}:${layout.name}`} layout={layout} />;
}
