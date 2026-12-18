/**
 * Glue between saved bin designs, the drawer layout and print files.
 */
import { binModelSize } from '@/lib/gridfinity/dimensions';
import {
  DEFAULT_BIN_PARAMS,
  DESIGN_LIMITS,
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
import { addBin, type AddBinOptions, setWorkspace } from '@/state/commands';
import {
  designDisplayName,
  hasUnsavedDraftWork,
  isDraftDirty,
  useDesignStore,
} from '@/state/designStore';
import { toast } from '@/state/toastStore';
import { confirmAction } from '@/state/uiStore';
import type { BinDesign } from '@/types/design';
import type { Bin, Layout } from '@/types/layout';

/**
 * Layout-bin options that place a saved design. If it doesn't fit as
 * designed, it may be placed a quarter turn round (see `rotateToFit`).
 */
export function designBinOptions(design: BinDesign): Omit<AddBinOptions, 'at'> {
  return {
    rotateToFit: true,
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
  // A 1U layout bin is the base alone, so it prints as a 1U solid block.
  const solid = bin.h < DESIGN_LIMITS.minHeightUnits || (design ? base.solid : false);
  return sanitizeBinParams({
    ...base,
    gridX: size.w,
    gridY: size.d,
    heightUnits: bin.h,
    // A solid block has no lip, so its lip setting must not tell two
    // identical prints apart (print list, file names).
    stackingLip: bin.stackingLip && !solid,
    solid,
  });
}

/**
 * What a layout bin changes about the design it was placed from: its size
 * (in the design's own orientation), height and stacking lip. Empty when the
 * bin is exactly as designed.
 */
export function binOverrides(bin: Bin, design: BinDesign): Partial<BinParams> {
  const size = binModelSize(bin);
  const p = design.params;
  const patch: Partial<BinParams> = {};
  if (size.w !== p.gridX) patch.gridX = size.w;
  if (size.d !== p.gridY) patch.gridY = size.d;
  if (bin.h !== p.heightUnits) patch.heightUnits = bin.h;
  // A 1U bin prints as a solid block (see `paramsForBin`); without this the
  // designer would show it as a 2U open bin.
  if (bin.h < DESIGN_LIMITS.minHeightUnits && !p.solid) patch.solid = true;
  // Solid designs are placed without a lip; that is not a change.
  if (!p.solid && bin.stackingLip !== p.stackingLip) patch.stackingLip = bin.stackingLip;
  return patch;
}

/**
 * Run `go` now, or once the user agrees to drop the designer's unsaved work.
 * The one place this question is asked, from the designer and the layout alike.
 */
export function confirmDiscardDraft(go: () => void): void {
  const s = useDesignStore.getState();
  if (!hasUnsavedDraftWork(s)) return go();
  const current = s.draft.designId ? s.designs.find((d) => d.id === s.draft.designId) : null;
  confirmAction({
    title: current ? 'Discard unsaved changes?' : 'Discard the bin you’re designing?',
    description: current
      ? `Your changes to “${designDisplayName(current)}” haven’t been saved.`
      : 'It hasn’t been saved. Save it first if you want to keep it in My bins.',
    confirmLabel: current ? 'Discard changes' : 'Discard bin',
    tone: 'danger',
    onConfirm: go,
  });
}

/**
 * Open a saved design in the bin designer, asking first when that would
 * throw away unsaved work. Opening the design already in the designer keeps
 * its edits.
 */
export function openDesignInDesigner(id: string, patch: Partial<BinParams> = {}): void {
  const s = useDesignStore.getState();
  if (!s.designs.some((d) => d.id === id)) {
    toast.warning('That saved bin no longer exists');
    return;
  }
  if (s.draft.designId === id && isDraftDirty(s)) {
    setWorkspace('designer');
    return;
  }
  confirmDiscardDraft(() => {
    const store = useDesignStore.getState();
    if (!store.openDesign(id)) return;
    if (Object.keys(patch).length > 0) store.setDraftParams(patch);
    setWorkspace('designer');
  });
}

/**
 * Open a layout bin in the designer: the saved design it was placed from
 * (resized like the bin, if it was), or a new draft with the bin's size when
 * it has none or its design was deleted.
 */
export function editBinInDesigner(bin: Bin): void {
  const store = useDesignStore.getState();
  const design = bin.designId ? store.designs.find((d) => d.id === bin.designId) : undefined;
  if (design) {
    openDesignInDesigner(design.id, binOverrides(bin, design));
    return;
  }
  const params = paramsForBin(bin, store.designs);
  confirmDiscardDraft(() => {
    const s = useDesignStore.getState();
    s.newDraft(params);
    s.setDraftDetails({ name: bin.name, color: bin.color });
    setWorkspace('designer');
  });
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

/**
 * Group a layout's bins into unique printable parts. Bins that print the
 * same are counted together whichever way round they sit in the drawer.
 */
export function layoutPrintList(layout: Layout, designs: readonly BinDesign[]): PrintListItem[] {
  const byKey = new Map<string, PrintListItem>();
  for (const bin of layout.bins) {
    const params = paramsForBin(bin, designs);
    // Unnamed bins are named by their printed size, not their footprint, so a
    // turned bin and an upright one share a name (and a file).
    const name = bin.name.trim() || binDisplayName({ name: '', ...binModelSize(bin) });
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
