import { useState } from 'react';
import { ClipboardCopy, Download, FileJson } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { SCHEMA_VERSION } from '@/lib/persistence/schema';
import { cn } from '@/lib/utils/cn';
import { useDesignStore } from '@/state/designStore';
import { exportLayouts, exportPayload, exportText } from '@/state/io';
import { useLayoutStore } from '@/state/layoutStore';
import { toast } from '@/state/toastStore';
import { useUiStore } from '@/state/uiStore';
import type { Layout } from '@/types/layout';

type Scope = 'current' | 'all' | 'choose';

export function ExportDialog() {
  const open = useUiStore((s) => s.dialog === 'export');
  const close = useUiStore((s) => s.closeDialog);
  if (!open) return null;
  return <ExportDialogContent onClose={close} />;
}

function ExportDialogContent({ onClose }: { onClose: () => void }) {
  const order = useLayoutStore((s) => s.order);
  const layouts = useLayoutStore((s) => s.layouts);
  const activeId = useLayoutStore((s) => s.activeId);
  const [scope, setScope] = useState<Scope>('current');
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(activeId ? [activeId] : []));
  // Re-render when saved bins change: they are part of the file.
  const designCount = useDesignStore((s) => s.designs.length);

  const ids: readonly string[] | 'all' =
    scope === 'current'
      ? activeId
        ? [activeId]
        : []
      : scope === 'all'
        ? 'all'
        : order.filter((id) => chosen.has(id));
  const selected = (ids === 'all' ? order : ids)
    .map((id) => layouts[id])
    .filter((l): l is Layout => !!l);
  const text = exportText(ids);
  const bytes = new Blob([text]).size;
  const binCount = selected.reduce((n, l) => n + l.bins.length, 0);
  const savedBins = designCount > 0 ? exportPayload(ids).designs.length : 0;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(exportText(ids));
      toast.success('Copied JSON to the clipboard');
    } catch {
      toast.error('Could not access the clipboard', 'Use Download instead.');
    }
  };

  const option = (value: Scope, label: string, description: string) => (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-2.5 rounded-[6px] border px-3 py-2 transition-colors',
        scope === value ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong',
      )}
    >
      <input
        type="radio"
        name="export-scope"
        value={value}
        checked={scope === value}
        onChange={() => setScope(value)}
        className="mt-0.5 accent-[var(--accent)]"
      />
      <span>
        <span className="block text-[12.5px] font-medium text-fg">{label}</span>
        <span className="block text-[11.5px] text-fg-3">{description}</span>
      </span>
    </label>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title="Export layouts"
      description="Download a JSON file you can keep as a backup, share, or import on another device."
      width={500}
      footer={
        <>
          <Button
            icon={<ClipboardCopy size={14} />}
            disabled={selected.length === 0}
            onClick={copy}
          >
            Copy JSON
          </Button>
          <Button
            variant="primary"
            icon={<Download size={14} />}
            disabled={selected.length === 0}
            onClick={() => {
              exportLayouts(ids);
              onClose();
            }}
          >
            Download
          </Button>
        </>
      }
    >
      <fieldset className="space-y-1.5">
        <legend className="sr-only">What to export</legend>
        {option('current', 'Current layout', layouts[activeId ?? '']?.name ?? '')}
        {option('all', `All layouts (${order.length})`, 'Everything saved in this browser.')}
        {option('choose', 'Choose layouts…', 'Pick exactly which layouts to include.')}
      </fieldset>
      {scope === 'choose' && (
        <ul className="scroll-thin mt-2 max-h-[200px] space-y-0.5 overflow-y-auto rounded-[6px] border border-line p-1.5">
          {order.map((id) => {
            const l = layouts[id];
            if (!l) return null;
            return (
              <li key={id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-[4px] px-1.5 py-1 hover:bg-surface-3">
                  <input
                    type="checkbox"
                    checked={chosen.has(id)}
                    onChange={(e) => {
                      const next = new Set(chosen);
                      if (e.target.checked) next.add(id);
                      else next.delete(id);
                      setChosen(next);
                    }}
                    className="accent-[var(--accent)]"
                  />
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">{l.name}</span>
                  <span className="text-[11.5px] text-fg-3 tabular">{l.bins.length} bins</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-3 flex items-center gap-2 rounded-[6px] bg-surface-2 px-3 py-2 text-[11.5px] text-fg-3">
        <FileJson size={15} className="shrink-0" aria-hidden="true" />
        <span className="tabular">
          {selected.length} {selected.length === 1 ? 'layout' : 'layouts'} · {binCount} bins ·{' '}
          {savedBins > 0 && `${savedBins} saved ${savedBins === 1 ? 'bin' : 'bins'} · `}
          {bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`} · format version{' '}
          {SCHEMA_VERSION}
        </span>
      </div>
    </Dialog>
  );
}
