/**
 * Import/export commands.
 */
import { exportFileName, serializeLayouts } from '@/lib/persistence/serialize';
import { downloadText } from '@/lib/utils/download';
import { useLayoutStore } from '@/state/layoutStore';
import { toast } from '@/state/toastStore';
import type { Layout } from '@/types/layout';

export function exportLayouts(ids: readonly string[] | 'all'): void {
  const s = useLayoutStore.getState();
  const list: Layout[] = (ids === 'all' ? s.order : ids)
    .map((id) => s.layouts[id])
    .filter((l): l is Layout => !!l);
  if (list.length === 0) {
    toast.warning('Nothing to export.');
    return;
  }
  const label = list.length === 1 ? list[0]!.name : 'gridfinity-layouts';
  try {
    downloadText(exportFileName(label), serializeLayouts(list));
    toast.success(
      list.length === 1 ? `Exported “${list[0]!.name}”` : `Exported ${list.length} layouts`,
      'Keep the file as a backup or import it on another device.',
    );
  } catch (e) {
    console.error(e);
    toast.error('Export failed', 'Your browser blocked the download.');
  }
}
