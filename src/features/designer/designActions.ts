/**
 * Glue between saved bin designs, the drawer layout and print files.
 */
import { binModelSize } from '@/lib/gridfinity/dimensions';
import {
  DEFAULT_BIN_PARAMS,
  binFileName,
  binParamsKey,
  sanitizeBinParams,
  type BinParams,
} from '@/lib/bin-generator/params';
import { meshToStl } from '@/lib/export/stl';
import { meshesTo3mf } from '@/lib/export/threemf';
import { createZip, uniqueName, type ZipEntry } from '@/lib/export/zip';
import { binDisplayName } from '@/lib/layout/factory';
import { slugify } from '@/lib/bin-generator/params';
import type { Point } from '@/lib/geometry/rect';
import { downloadBlob } from '@/lib/utils/download';
import { buildGeometry } from '@/features/designer/geometryClient';
import { addBin, type AddBinOptions } from '@/state/commands';
import { designDisplayName, useDesignStore } from '@/state/designStore';
import { usePrefsStore } from '@/state/prefsStore';
import { toast } from '@/state/toastStore';
import type { BinDesign } from '@/types/design';
import type { Bin, Layout } from '@/types/layout';

/** Layout-bin options that place a saved design. */
export function designBinOptions(design: BinDesign): Omit<AddBinOptions, 'at'> {
  return {
    h: design.params.heightUnits,
    meta: {
      name: designDisplayName(design),
      color: design.color,
      stackingLip: design.params.stackingLip && !design.params.solid,
      designId: design.id,
    },
  };
}

/** Add a saved design to the active layout. Returns the new bin id. */
export function placeDesign(design: BinDesign, at?: Point): string | null {
  return addBin(
    { w: design.params.gridX, d: design.params.gridY },
    { ...designBinOptions(design), ...(at ? { at } : {}) },
  );
}

/**
 * Generator parameters for a bin in a layout: the saved design it came from
 * (with the bin's current size, height and lip), or a plain open bin.
 */
export function paramsForBin(bin: Bin, designs: readonly BinDesign[]): BinParams {
  const size = binModelSize(bin);
  const design = bin.designId ? designs.find((d) => d.id === bin.designId) : undefined;
  const base = design?.params ?? { ...DEFAULT_BIN_PARAMS, labelTab: 'full' as const };
  return sanitizeBinParams({
    ...base,
    gridX: size.w,
    gridY: size.d,
    heightUnits: bin.h,
    stackingLip: bin.stackingLip,
    solid: design ? base.solid : false,
  });
}

/** Open a layout bin in the designer (its design, or a new draft with its size). */
export function editBinInDesigner(bin: Bin): void {
  const store = useDesignStore.getState();
  const params = paramsForBin(bin, store.designs);
  const design = bin.designId ? store.designs.find((d) => d.id === bin.designId) : undefined;
  if (design) {
    store.openDesign(design.id);
    store.setDraftParams(params);
  } else {
    store.newDraft(params);
    store.setDraftDetails({ name: bin.name, color: bin.color });
  }
  usePrefsStore.getState().setPrefs({ workspace: 'designer' });
}

export type PrintFormat = 'stl' | '3mf';

/** Build and download one bin's print file. Resolves to false on failure. */
export async function downloadPrintFile(
  params: BinParams,
  name: string,
  format: PrintFormat,
): Promise<boolean> {
  try {
    const { geometry } = await buildGeometry(params);
    const label = name.trim() || 'Gridfinity bin';
    const file = binFileName(params, name, format);
    const bytes =
      format === 'stl'
        ? meshToStl(geometry.print, label)
        : meshesTo3mf([{ name: label, mesh: geometry.print }], label);
    downloadBlob(file, bytes, format === 'stl' ? 'model/stl' : 'model/3mf');
    return true;
  } catch (e) {
    console.error(e);
    toast.error(
      'Could not make the print file',
      e instanceof Error ? e.message : 'Something went wrong while building the bin.',
    );
    return false;
  }
}

export interface PrintListItem {
  params: BinParams;
  name: string;
  count: number;
}

/** Group a layout's bins into unique printable parts. */
export function layoutPrintList(layout: Layout, designs: readonly BinDesign[]): PrintListItem[] {
  const byKey = new Map<string, PrintListItem>();
  for (const bin of layout.bins) {
    const params = paramsForBin(bin, designs);
    const name = bin.name.trim() || binDisplayName(bin);
    // Same shape but different names are listed separately so files stay recognisable.
    const key = `${binParamsKey(params)}|${name}`;
    const item = byKey.get(key);
    if (item) item.count++;
    else byKey.set(key, { params, name, count: 1 });
  }
  return [...byKey.values()];
}

/**
 * Download a zip with one STL per unique bin in the layout and a parts list
 * saying how many of each to print.
 */
export async function downloadLayoutPrintFiles(
  layout: Layout,
  onProgress?: (done: number, total: number) => void,
): Promise<boolean> {
  const items = layoutPrintList(layout, useDesignStore.getState().designs);
  if (items.length === 0) {
    toast.warning('This layout has no bins to print.');
    return false;
  }
  try {
    const entries: ZipEntry[] = [];
    const used = new Set<string>();
    const lines = [
      `Print list for “${layout.name}”`,
      `${layout.bins.length} bins, ${items.length} different parts.`,
      '',
    ];
    let done = 0;
    onProgress?.(0, items.length);
    for (const item of items) {
      const { geometry } = await buildGeometry(item.params);
      const file = uniqueName(`${item.count}x-${binFileName(item.params, item.name, 'stl')}`, used);
      entries.push({ name: file, data: meshToStl(geometry.print, item.name) });
      lines.push(`${item.count} × ${item.name} → ${file}`);
      onProgress?.(++done, items.length);
    }
    lines.push(
      '',
      'Each STL is one bin, already flat on the bed. Print the number shown before each file name.',
    );
    entries.push({ name: 'print-list.txt', data: lines.join('\n') + '\n' });
    downloadBlob(
      `${slugify(layout.name, 'layout')}-print-files.zip`,
      createZip(entries),
      'application/zip',
    );
    toast.success(
      `Downloaded ${items.length} print file${items.length === 1 ? '' : 's'}`,
      'The zip includes a list of how many of each to print.',
    );
    return true;
  } catch (e) {
    console.error(e);
    toast.error(
      'Could not make the print files',
      e instanceof Error ? e.message : 'Something went wrong while building the bins.',
    );
    return false;
  }
}
