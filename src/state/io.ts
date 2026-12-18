/**
 * Import/export commands.
 */
import { LIMITS } from '@/config/gridfinity';
import { MAX_DESIGNS } from '@/lib/persistence/designs';
import { exportFileName, type ImportResult, serializeLayouts } from '@/lib/persistence/serialize';
import { downloadText } from '@/lib/utils/download';
import { useDesignStore } from '@/state/designStore';
import { useLayoutStore } from '@/state/layoutStore';
import { toast } from '@/state/toastStore';
import type { BinDesign } from '@/types/design';
import type { Layout } from '@/types/layout';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function designIdsUsedBy(layouts: readonly Layout[]): Set<string> {
  const ids = new Set<string>();
  for (const l of layouts) for (const b of l.bins) if (b.designId) ids.add(b.designId);
  return ids;
}

/**
 * The saved bins an export carries. A full export is a backup, so it carries
 * every saved bin; a partial one carries just the designs its bins use.
 */
export function designsForExport(
  layouts: readonly Layout[],
  full: boolean,
  designs: readonly BinDesign[] = useDesignStore.getState().designs,
): BinDesign[] {
  if (full) return [...designs];
  const used = designIdsUsedBy(layouts);
  return designs.filter((d) => used.has(d.id));
}

export interface ExportPayload {
  layouts: Layout[];
  designs: BinDesign[];
  /** Name for the file. */
  label: string;
}

/**
 * What an export of `ids` contains. `'all'` is a full backup with every saved
 * bin; a list of layouts (even all of them) carries only the designs they use.
 */
export function exportPayload(ids: readonly string[] | 'all'): ExportPayload {
  const s = useLayoutStore.getState();
  const layouts: Layout[] = (ids === 'all' ? s.order : ids)
    .map((id) => s.layouts[id])
    .filter((l): l is Layout => !!l);
  const label = layouts.length === 1 ? layouts[0]!.name : 'gridfinity-layouts';
  return { layouts, designs: designsForExport(layouts, ids === 'all'), label };
}

/** The export file for `ids` as JSON text (also used for “Copy JSON”). */
export function exportText(ids: readonly string[] | 'all', now = new Date()): string {
  const { layouts, designs } = exportPayload(ids);
  return serializeLayouts(layouts, now, designs);
}

export function exportLayouts(ids: readonly string[] | 'all'): void {
  const { layouts: list, designs, label } = exportPayload(ids);
  if (list.length === 0) {
    toast.warning('Nothing to export.');
    return;
  }
  try {
    downloadText(exportFileName(label), serializeLayouts(list, new Date(), designs));
    toast.success(
      list.length === 1 ? `Exported “${list[0]!.name}”` : `Exported ${list.length} layouts`,
      designs.length > 0
        ? `With ${plural(designs.length, 'saved bin', 'saved bins')}. Keep the file as a backup or import it on another device.`
        : 'Keep the file as a backup or import it on another device.',
    );
  } catch (e) {
    console.error(e);
    toast.error('Export failed', 'Your browser blocked the download.');
  }
}

export interface ImportOutcome {
  /** Ids of the layouts added, in file order. */
  layoutIds: string[];
  /** How many layouts were chosen for import. */
  requested: number;
  designsAdded: number;
  /** Saved bins that were already here and are reused. */
  designsReused: number;
  /** Saved bins left out because the list of saved bins is full. */
  designsRejected: number;
}

/**
 * Import the chosen layouts (indexes into `result.layouts`) and the saved
 * bins they need, then report the outcome. Saved bins that no layout in the
 * file uses (a full backup) are imported too; ones used only by layouts that
 * weren't chosen are not. Bins are re-pointed at the designs as stored here;
 * a bin whose design couldn't be added prints as a plain bin.
 */
export function importParsedFile(
  result: ImportResult,
  chosen: Iterable<number> = result.layouts.keys(),
): ImportOutcome {
  const picked = new Set(chosen);
  const wanted = result.layouts.filter((_, i) => picked.has(i));
  const outcome: ImportOutcome = {
    layoutIds: [],
    requested: wanted.length,
    designsAdded: 0,
    designsReused: 0,
    designsRejected: 0,
  };
  if (result.fatal || wanted.length === 0) return outcome;

  const room = Math.max(0, LIMITS.maxLayouts - useLayoutStore.getState().order.length);
  let layouts = wanted.slice(0, room);

  if (layouts.length > 0 && result.designs.length > 0) {
    const usedHere = designIdsUsedBy(layouts);
    const usedAnywhere = designIdsUsedBy(result.layouts);
    const designs = result.designs.filter((d) => usedHere.has(d.id) || !usedAnywhere.has(d.id));
    const fileIds = new Set(result.designs.map((d) => d.id));
    const r = useDesignStore.getState().importDesigns(designs);
    outcome.designsAdded = r.added;
    outcome.designsReused = r.skipped;
    outcome.designsRejected = r.rejected;
    layouts = layouts.map((l) => ({
      ...l,
      bins: l.bins.map((b) => {
        if (!b.designId) return b;
        const id = r.idMap[b.designId];
        if (id) return id === b.designId ? b : { ...b, designId: id };
        // Its design is in the file but couldn't be added: don't let the bin
        // point at an unrelated saved bin that happens to share the id.
        if (fileIds.has(b.designId)) {
          const { designId: _drop, ...plain } = b;
          return plain;
        }
        return b;
      }),
    }));
  }

  outcome.layoutIds = layouts.length > 0 ? useLayoutStore.getState().importLayouts(layouts) : [];
  reportImport(outcome);
  return outcome;
}

function reportImport(o: ImportOutcome): void {
  const n = o.layoutIds.length;
  const added =
    o.designsAdded > 0
      ? `Also added ${plural(o.designsAdded, 'saved bin', 'saved bins')} to My bins.`
      : undefined;
  if (n === 0) {
    toast.warning('No layouts were imported', 'The layout limit was reached. Delete some first.');
  } else if (n < o.requested) {
    toast.warning(
      `Imported ${n} of ${o.requested} layouts`,
      ['The layout limit was reached.', added].filter(Boolean).join(' '),
    );
  } else {
    const name = useLayoutStore.getState().layouts[o.layoutIds[0]!]?.name;
    toast.success(n === 1 ? `Imported “${name}”` : `Imported ${n} layouts`, added);
  }
  if (o.designsRejected > 0) {
    toast.warning(
      `${plural(o.designsRejected, 'saved bin was', 'saved bins were')} not added`,
      `You can keep up to ${MAX_DESIGNS} saved bins. Bins placed from the missing ones print as plain bins.`,
    );
  }
}
