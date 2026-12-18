/**
 * Print-file controls shown in the layout editor: one bin (inspector) and a
 * whole layout (layout panel).
 */
import { useState } from 'react';
import { Download, Loader2, PencilRuler, Package } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Section } from '@/components/ui/Section';
import { describeBinParams } from '@/lib/bin-generator/params';
import {
  downloadLayoutPrintFiles,
  downloadPrintFile,
  editBinInDesigner,
  layoutPrintList,
  paramsForBin,
} from '@/features/designer/designActions';
import { binDisplayName } from '@/lib/layout/factory';
import { useDesignStore } from '@/state/designStore';
import type { Bin, Layout } from '@/types/layout';

export function BinPrintSection({ bin }: { bin: Bin }) {
  const designs = useDesignStore((s) => s.designs);
  const [busy, setBusy] = useState(false);
  const design = bin.designId ? designs.find((d) => d.id === bin.designId) : undefined;
  const params = paramsForBin(bin, designs);
  return (
    <Section title="Print file">
      <p className="mb-2 text-[11.5px] leading-snug text-fg-3">
        {design
          ? `From the saved bin “${design.name.trim() || describeBinParams(design.params)}”, at this size.`
          : 'A standard open bin at this size. Open it in the designer to add compartments, magnets and more.'}
      </p>
      <p className="mb-2 text-[12px] text-fg-2">{describeBinParams(params)}</p>
      <div className="flex gap-2">
        <Button
          size="sm"
          className="flex-1"
          icon={busy ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await downloadPrintFile(params, bin.name.trim() || binDisplayName(bin), 'stl');
            setBusy(false);
          }}
        >
          Download STL
        </Button>
        <Button
          size="sm"
          className="flex-1"
          icon={<PencilRuler size={13} />}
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
  const items = layoutPrintList(layout, designs);
  return (
    <Section title="Print files">
      <p className="mb-2 text-[11.5px] leading-snug text-fg-3">
        {layout.bins.length === 0
          ? 'Add bins to download their print files.'
          : `${layout.bins.length} bins as ${items.length} different ${items.length === 1 ? 'part' : 'parts'}, in one zip with a list of how many to print.`}
      </p>
      <Button
        size="sm"
        className="w-full"
        disabled={layout.bins.length === 0 || progress !== null}
        icon={progress ? <Loader2 size={13} className="animate-spin" /> : <Package size={13} />}
        onClick={async () => {
          await downloadLayoutPrintFiles(layout, (done, total) => setProgress({ done, total }));
          setProgress(null);
        }}
      >
        {progress
          ? `Building ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…`
          : 'Download all print files (.zip)'}
      </Button>
    </Section>
  );
}
