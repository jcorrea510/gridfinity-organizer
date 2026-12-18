/**
 * Print-file controls shown in the layout editor: one bin (inspector) and a
 * whole layout (layout panel).
 */
import { useMemo, useState } from 'react';
import { Download, Loader2, PencilRuler, Package } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Section } from '@/components/ui/Section';
import { binFileName, describeBinParams } from '@/lib/bin-generator/params';
import {
  downloadLayoutPrintFiles,
  downloadPrintFile,
  editBinInDesigner,
  layoutPrintList,
  paramsForBin,
} from '@/features/designer/designActions';
import { designDisplayName, useDesignStore } from '@/state/designStore';
import { announce } from '@/state/toastStore';
import type { Bin, Layout } from '@/types/layout';

export function BinPrintSection({ bin }: { bin: Bin }) {
  const designs = useDesignStore((s) => s.designs);
  const [busy, setBusy] = useState(false);
  const design = bin.designId ? designs.find((d) => d.id === bin.designId) : undefined;
  const params = paramsForBin(bin, designs);
  // A named bin keeps its name in the file; an unnamed one gets the standard
  // `gridfinity-2x3x6u` name rather than a description of its footprint.
  const fileLabel = bin.name.trim() || design?.name.trim() || '';
  const download = async () => {
    setBusy(true);
    try {
      if (await downloadPrintFile(params, fileLabel, 'stl')) {
        announce(`Downloaded ${binFileName(params, fileLabel, 'stl')}.`);
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Print file">
      <p className="mb-2 text-[11.5px] leading-snug text-fg-3">
        {design
          ? `From the saved bin “${designDisplayName(design)}”, at this size.`
          : 'A standard open bin at this size. Open it in the designer to add compartments, magnets and more.'}
      </p>
      <p className="mb-2 text-[12px] text-fg-2">{describeBinParams(params)}</p>
      <div className="flex gap-2">
        <Button
          size="sm"
          className="flex-1"
          icon={
            busy ? (
              <Loader2 size={13} className="animate-spin" aria-hidden="true" />
            ) : (
              <Download size={13} aria-hidden="true" />
            )
          }
          aria-busy={busy || undefined}
          disabled={busy}
          onClick={() => void download()}
        >
          Download STL
        </Button>
        <Button
          size="sm"
          className="flex-1"
          icon={<PencilRuler size={13} aria-hidden="true" />}
          title={
            design
              ? `Open “${designDisplayName(design)}” in the bin designer`
              : 'Open this bin in the bin designer'
          }
          onClick={() => editBinInDesigner(bin)}
        >
          {design ? 'Edit design' : 'Customize'}
        </Button>
      </div>
    </Section>
  );
}

export function LayoutPrintSection({ layout }: { layout: Layout }) {
  const designs = useDesignStore((s) => s.designs);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const items = useMemo(() => layoutPrintList(layout, designs), [layout, designs]);
  const count = layout.bins.length;
  const parts = items.length;
  const download = async () => {
    setProgress({ done: 0, total: parts });
    try {
      await downloadLayoutPrintFiles(layout, (done, total) => setProgress({ done, total }));
    } finally {
      setProgress(null);
    }
  };
  return (
    <Section title="Print files">
      <p className="mb-2 text-[11.5px] leading-snug text-fg-3">
        {count === 0
          ? 'Add bins to download their print files.'
          : count === parts
            ? `${count} ${count === 1 ? 'bin' : 'different bins'}, in one zip with a list of what to print.`
            : `${count} bins as ${parts} different ${parts === 1 ? 'part' : 'parts'}, in one zip with a list of how many of each to print.`}
      </p>
      <Button
        size="sm"
        className="w-full"
        disabled={count === 0 || progress !== null}
        aria-busy={progress !== null || undefined}
        icon={
          progress ? (
            <Loader2 size={13} className="animate-spin" aria-hidden="true" />
          ) : (
            <Package size={13} aria-hidden="true" />
          )
        }
        onClick={() => void download()}
      >
        {progress
          ? `Building ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…`
          : 'Download all print files (.zip)'}
      </Button>
      <p className="sr-only" aria-live="polite">
        {progress ? `Building print files, ${progress.done} of ${progress.total} done.` : ''}
      </p>
    </Section>
  );
}
