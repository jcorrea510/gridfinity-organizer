import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FileUp, Upload, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { TextArea } from '@/components/ui/Field';
import { MAX_IMPORT_BYTES } from '@/lib/persistence/schema';
import { type ImportResult, parseImportText } from '@/lib/persistence/serialize';
import { cn } from '@/lib/utils/cn';
import { readFileAsText } from '@/lib/utils/download';
import { fitView } from '@/state/commands';
import { useDesignStore } from '@/state/designStore';
import { useLayoutStore } from '@/state/layoutStore';
import { toast } from '@/state/toastStore';
import { useUiStore } from '@/state/uiStore';

export function ImportDialog() {
  const open = useUiStore((s) => s.dialog === 'import');
  const close = useUiStore((s) => s.closeDialog);
  if (!open) return null;
  return <ImportDialogContent onClose={close} />;
}

function ImportDialogContent({ onClose }: { onClose: () => void }) {
  const pending = useUiStore((s) => s.pendingImportText);
  const setPending = useUiStore((s) => s.setPendingImport);
  const [source, setSource] = useState<{ name: string; text: string } | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [handledPending, setHandledPending] = useState<typeof pending>(null);

  const load = (name: string, text: string) => {
    const r = parseImportText(text);
    setSource({ name, text });
    setResult(r);
    setChosen(new Set(r.layouts.map((_, i) => i)));
  };

  // A file dropped anywhere on the window arrives via the UI store.
  if (pending && pending !== handledPending) {
    setHandledPending(pending);
    load(pending.name, pending.text);
  }

  // Clear the dropped file once this dialog goes away.
  useEffect(() => () => setPending(null), [setPending]);

  const readFile = async (file: File) => {
    try {
      load(file.name, await readFileAsText(file, MAX_IMPORT_BYTES));
    } catch (e) {
      setSource({ name: file.name, text: '' });
      setResult({
        layouts: [],
        issues: [],
        designs: [],
        fatal: e instanceof Error ? e.message : 'The file could not be read.',
      });
    }
  };

  const doImport = () => {
    if (!result) return;
    let layouts = result.layouts.filter((_, i) => chosen.has(i));
    if (layouts.length === 0) return;
    let designNote: string | undefined;
    if (result.designs.length > 0) {
      const { added, idMap } = useDesignStore.getState().importDesigns(result.designs);
      // Point bins at the designs as they are stored here.
      layouts = layouts.map((l) => ({
        ...l,
        bins: l.bins.map((b) => {
          if (!b.designId) return b;
          const id = idMap[b.designId];
          return id ? { ...b, designId: id } : b;
        }),
      }));
      if (added > 0)
        designNote = `Also added ${added} saved ${added === 1 ? 'bin' : 'bins'} to My bins.`;
    }
    const ids = useLayoutStore.getState().importLayouts(layouts);
    if (ids.length < layouts.length) {
      toast.warning(
        `Imported ${ids.length} of ${layouts.length} layouts`,
        'The layout limit was reached.',
      );
    } else {
      toast.success(
        ids.length === 1
          ? `Imported “${useLayoutStore.getState().layouts[ids[0]!]?.name}”`
          : `Imported ${ids.length} layouts`,
        designNote,
      );
    }
    onClose();
    requestAnimationFrame(fitView);
  };

  const warnings = result?.issues.filter((i) => i.severity === 'warning') ?? [];
  const errors = result?.issues.filter((i) => i.severity === 'error') ?? [];

  return (
    <Dialog
      open
      onClose={onClose}
      title="Import layouts"
      description="Import a Gridfinity Organizer JSON file. Imported layouts are added alongside your existing ones."
      width={540}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            icon={<Upload size={14} />}
            disabled={!result || result.fatal !== null || chosen.size === 0}
            onClick={doImport}
          >
            Import {chosen.size > 0 ? chosen.size : ''} {chosen.size === 1 ? 'layout' : 'layouts'}
          </Button>
        </>
      }
    >
      {!pasteMode ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragOver(false);
            const file = e.dataTransfer.files[0];
            if (file) void readFile(file);
          }}
          className={cn(
            'flex flex-col items-center rounded-[8px] border border-dashed px-4 py-6 text-center transition-colors',
            dragOver ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface-2',
          )}
        >
          <FileUp size={22} className="text-fg-3" aria-hidden="true" />
          <p className="mt-2 text-[12.5px] font-medium text-fg">
            {source ? source.name : 'Drop a .json file here'}
          </p>
          <p className="mt-0.5 text-[11.5px] text-fg-3">
            Up to {Math.round(MAX_IMPORT_BYTES / 1024 / 1024)} MB
          </p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" onClick={() => fileRef.current?.click()}>
              {source ? 'Choose another file' : 'Choose file…'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPasteMode(true)}>
              Paste JSON instead
            </Button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void readFile(file);
              e.target.value = '';
            }}
          />
        </div>
      ) : (
        <div>
          <label htmlFor="import-paste" className="mb-1 block text-[11.5px] font-medium text-fg-2">
            Paste exported JSON
          </label>
          <TextArea
            id="import-paste"
            rows={8}
            className="font-mono text-[11.5px]"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder='{ "format": "gridfinity-organizer", "version": 1, "layouts": [ … ] }'
          />
          <div className="mt-2 flex gap-2">
            <Button
              size="sm"
              onClick={() => load('Pasted JSON', pasteText)}
              disabled={!pasteText.trim()}
            >
              Check JSON
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPasteMode(false)}>
              Choose a file instead
            </Button>
          </div>
        </div>
      )}

      {result?.fatal && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-[6px] border border-danger/30 bg-danger-soft px-3 py-2 text-[12.5px] text-danger"
        >
          <XCircle size={15} className="mt-px shrink-0" aria-hidden="true" />
          <div>
            <p className="font-medium">This file can't be imported.</p>
            <p className="mt-0.5">{result.fatal}</p>
          </div>
        </div>
      )}

      {result && result.layouts.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-[12px] font-semibold text-fg">
            Found {result.layouts.length} {result.layouts.length === 1 ? 'layout' : 'layouts'}
          </p>
          <ul className="scroll-thin max-h-[180px] space-y-0.5 overflow-y-auto rounded-[6px] border border-line p-1.5">
            {result.layouts.map((l, i) => (
              <li key={`${l.id}-${i}`}>
                <label className="flex cursor-pointer items-center gap-2 rounded-[4px] px-1.5 py-1 hover:bg-surface-3">
                  <input
                    type="checkbox"
                    checked={chosen.has(i)}
                    onChange={(e) => {
                      const next = new Set(chosen);
                      if (e.target.checked) next.add(i);
                      else next.delete(i);
                      setChosen(next);
                    }}
                    className="accent-[var(--accent)]"
                  />
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">{l.name}</span>
                  <span className="text-[11.5px] text-fg-3 tabular">
                    {l.grid.cols} × {l.grid.rows} · {l.bins.length} bins
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(warnings.length > 0 || errors.length > 0) && (
        <details className="mt-3 rounded-[6px] border border-warning/30 bg-warning-soft px-3 py-2 text-[12px]">
          <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-warning">
            <AlertTriangle size={14} aria-hidden="true" />
            {errors.length > 0 && `${errors.length} skipped · `}
            {warnings.length} {warnings.length === 1 ? 'value was' : 'values were'} repaired
          </summary>
          <ul className="scroll-thin mt-1.5 max-h-[140px] space-y-0.5 overflow-y-auto text-fg-2">
            {[...errors, ...warnings].slice(0, 50).map((issue, i) => (
              <li key={i}>
                <span className="font-mono text-[11px] text-fg-3">{issue.path}</span> —{' '}
                {issue.message}
              </li>
            ))}
            {errors.length + warnings.length > 50 && (
              <li className="text-fg-3">…and {errors.length + warnings.length - 50} more</li>
            )}
          </ul>
        </details>
      )}
    </Dialog>
  );
}
