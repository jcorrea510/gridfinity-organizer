/**
 * The bin designer workspace: parameters, live 3D preview, saving, print files
 * and the list of saved bins. Loaded on demand (it pulls in three.js and the
 * geometry engine).
 */
import { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CircleCheck,
  CircleX,
  Copy,
  Download,
  Ellipsis,
  LayoutGrid,
  Loader2,
  Plus,
  Save,
  Scissors,
  Spline,
  Trash2,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/Button';
import { ColorPicker } from '@/components/ui/ColorPicker';
import { FieldLabel, Input, TextArea } from '@/components/ui/Field';
import { Menu, MenuItem, MenuSeparator } from '@/components/ui/Menu';
import { Section } from '@/components/ui/Section';
import { Tooltip } from '@/components/ui/Tooltip';
import { binColorVar } from '@/config/palette';
import { binEnvelopeMm, describeBinParams, printerFits } from '@/lib/bin-generator/params';
import { cn } from '@/lib/utils/cn';
import { BinViewport, type ViewPreset } from '@/features/designer/BinViewport';
import { DesignerParams } from '@/features/designer/DesignerParams';
import {
  downloadPrintFile,
  placeDesign,
  type PrintFormat,
} from '@/features/designer/designActions';
import { useBinGeometry } from '@/features/designer/useBinGeometry';
import {
  designDisplayName,
  isDraftDirty,
  startDesignSync,
  useDesignStore,
} from '@/state/designStore';
import { useActiveLayout } from '@/state/layoutStore';
import { usePrefsStore } from '@/state/prefsStore';
import { toast } from '@/state/toastStore';
import { confirmAction } from '@/state/uiStore';
import type { BinDesign } from '@/types/design';

const fmt = (v: number) => (Math.round(v * 10) / 10).toLocaleString();

const VIEW_OPTIONS: { preset: ViewPreset; label: string }[] = [
  { preset: 'iso', label: '3D' },
  { preset: 'front', label: 'Front' },
  { preset: 'top', label: 'Top' },
  { preset: 'bottom', label: 'Under' },
];

/* -------------------------------------------------------------------------- */
/* Viewport                                                                   */
/* -------------------------------------------------------------------------- */

function Viewport({ className }: { className?: string }) {
  const params = useDesignStore((s) => s.draft.params);
  const color = useDesignStore((s) => s.draft.color);
  const { result, building, error } = useBinGeometry(params);
  const [section, setSection] = useState(false);
  const [edges, setEdges] = useState(true);
  const [view, setView] = useState<{ preset: ViewPreset; nonce: number }>({
    preset: 'iso',
    nonce: 0,
  });
  const env = binEnvelopeMm(params);
  const g = result?.geometry;
  const webgl = useMemo(() => {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
    } catch {
      return false;
    }
  }, []);

  const tool =
    'flex h-7 items-center gap-1 rounded-[5px] px-2 text-[12px] font-medium text-fg-2 hover:bg-surface-3 hover:text-fg aria-pressed:bg-accent-soft aria-pressed:text-accent-text';

  return (
    <div
      className={cn(
        'relative min-h-0 overflow-hidden bg-[radial-gradient(ellipse_at_50%_35%,var(--surface)_0%,var(--canvas-bg)_75%)]',
        className,
      )}
    >
      {webgl ? (
        <BinViewport
          mesh={g?.preview ?? null}
          color={binColorVar(color)}
          section={section}
          showEdges={edges}
          view={view}
          className="absolute inset-0"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-[13px] text-fg-3">
          This browser can’t show 3D graphics, but you can still save bins and download print files.
        </div>
      )}

      {/* Size readout */}
      <div className="pointer-events-none absolute top-3 left-3 rounded-[6px] border border-line bg-surface/90 px-2.5 py-1.5 shadow-sm backdrop-blur">
        <p className="text-[13px] font-semibold text-fg tabular" data-testid="designer-size">
          {fmt(env.widthMm)} × {fmt(env.depthMm)} × {fmt(env.heightMm)} mm
        </p>
        <p className="text-[11.5px] text-fg-3 tabular">
          {params.gridX}×{params.gridY} grid · {params.heightUnits}U
          {params.stackingLip && !params.solid ? ' + lip' : ''}
        </p>
      </div>

      {/* View tools */}
      <div className="absolute top-3 right-3 flex flex-col items-end gap-1.5">
        <div
          role="group"
          aria-label="Camera view"
          className="flex gap-0.5 rounded-[7px] border border-line bg-surface/90 p-0.5 shadow-sm backdrop-blur"
        >
          {VIEW_OPTIONS.map((o) => (
            <button
              key={o.preset}
              type="button"
              className={tool}
              onClick={() => setView((v) => ({ preset: o.preset, nonce: v.nonce + 1 }))}
            >
              {o.label}
            </button>
          ))}
        </div>
        <div className="flex gap-0.5 rounded-[7px] border border-line bg-surface/90 p-0.5 shadow-sm backdrop-blur">
          <button
            type="button"
            className={tool}
            aria-pressed={section}
            title="Cut the bin in half to see inside"
            onClick={() => setSection((s) => !s)}
          >
            <Scissors size={13} aria-hidden="true" /> Cut view
          </button>
          <button
            type="button"
            className={tool}
            aria-pressed={edges}
            title="Outline edges"
            onClick={() => setEdges((s) => !s)}
          >
            <Spline size={13} aria-hidden="true" /> Edges
          </button>
        </div>
      </div>

      {/* Status */}
      <div
        className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-1.5 text-[11.5px] text-fg-3 tabular"
        role="status"
        aria-live="polite"
      >
        {building ? (
          <>
            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
            {result ? 'Updating…' : 'Starting the 3D engine…'}
          </>
        ) : error ? null : g ? (
          <>
            <Check size={12} aria-hidden="true" />
            {g.triangleCount.toLocaleString()} triangles · {fmt(g.volumeMm3 / 1000)} cm³ solid ·
            built in {result.ms} ms
          </>
        ) : null}
      </div>
      <p className="pointer-events-none absolute right-3 bottom-3 hidden text-[11px] text-fg-3 sm:block">
        Drag to turn · scroll to zoom · right-drag to pan
      </p>

      {error && (
        <div
          role="alert"
          className="absolute inset-x-3 bottom-10 mx-auto flex max-w-md items-start gap-2 rounded-[8px] border border-danger/30 bg-surface px-3 py-2 text-[12.5px] text-fg shadow-md"
        >
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
          <span>
            This combination couldn’t be built: {error} Try fewer compartments or a thinner wall.
          </span>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Details: name, save, print, place                                          */
/* -------------------------------------------------------------------------- */

function SaveState() {
  const dirty = useDesignStore(isDraftDirty);
  const saved = useDesignStore(
    (s) => !!s.draft.designId && s.designs.some((d) => d.id === s.draft.designId),
  );
  if (!saved) return <span className="text-[11.5px] text-fg-3">Not saved yet</span>;
  return dirty ? (
    <span className="text-[11.5px] font-medium text-warning">Unsaved changes</span>
  ) : (
    <span className="flex items-center gap-1 text-[11.5px] text-success">
      <Check size={12} aria-hidden="true" /> Saved
    </span>
  );
}

function DetailsPanel() {
  const draft = useDesignStore((s) => s.draft);
  const setDetails = useDesignStore((s) => s.setDraftDetails);
  const saveDraft = useDesignStore((s) => s.saveDraft);
  const saveDraftAsNew = useDesignStore((s) => s.saveDraftAsNew);
  const dirty = useDesignStore(isDraftDirty);
  const isSaved = useDesignStore(
    (s) => !!s.draft.designId && s.designs.some((d) => d.id === s.draft.designId),
  );
  const layout = useActiveLayout();
  const setPrefs = usePrefsStore((s) => s.setPrefs);
  const [busy, setBusy] = useState<PrintFormat | null>(null);
  const nameId = useId();
  const notesId = useId();
  const fits = printerFits(draft.params);
  const placeholder = describeBinParams(draft.params);

  const save = () => {
    const d = saveDraft();
    toast.success(
      isSaved ? `Saved “${designDisplayName(d)}”` : `“${designDisplayName(d)}” added to My bins`,
      'Saved bins also appear in the Library, ready to place in a layout.',
    );
  };

  const download = async (format: PrintFormat) => {
    setBusy(format);
    await downloadPrintFile(draft.params, draft.name || placeholder, format);
    setBusy(null);
  };

  const place = () => {
    const d = dirty
      ? saveDraft()
      : useDesignStore.getState().designs.find((x) => x.id === draft.designId);
    if (!d) return;
    setPrefs({ workspace: 'layout' });
    requestAnimationFrame(() => {
      if (placeDesign(d)) {
        toast.success(
          `Placed “${designDisplayName(d)}”`,
          layout ? `In ${layout.name}.` : undefined,
        );
      }
    });
  };

  return (
    <>
      <Section title="This bin" actions={<SaveState />}>
        <div className="space-y-2.5">
          <div>
            <FieldLabel htmlFor={nameId}>Name</FieldLabel>
            <Input
              id={nameId}
              value={draft.name}
              placeholder={placeholder}
              maxLength={120}
              onChange={(e) => setDetails({ name: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') save();
              }}
            />
          </div>
          <div>
            <FieldLabel>Colour</FieldLabel>
            <ColorPicker value={draft.color} onChange={(c) => setDetails({ color: c })} />
          </div>
          <div>
            <FieldLabel htmlFor={notesId}>Notes</FieldLabel>
            <TextArea
              id={notesId}
              rows={2}
              value={draft.notes}
              placeholder="What goes in it, filament, print settings…"
              onChange={(e) => setDetails({ notes: e.target.value })}
            />
          </div>
          <div className="flex gap-2">
            <Button
              variant="primary"
              size="md"
              icon={<Save size={14} />}
              className="flex-1"
              disabled={isSaved && !dirty}
              onClick={save}
            >
              {isSaved ? 'Save changes' : 'Save bin'}
            </Button>
            {isSaved && (
              <Tooltip content="Keep the saved one and save this as another bin">
                <Button
                  variant="secondary"
                  size="md"
                  icon={<Copy size={14} />}
                  onClick={() => {
                    const d = saveDraftAsNew();
                    toast.success(`Saved “${designDisplayName(d)}” as a new bin`);
                  }}
                >
                  Save as new
                </Button>
              </Tooltip>
            )}
          </div>
        </div>
      </Section>

      <Section title="Print">
        <div className="space-y-2.5">
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="md"
              className="flex-1"
              icon={
                busy === 'stl' ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Download size={14} />
                )
              }
              disabled={busy !== null}
              onClick={() => void download('stl')}
            >
              STL
            </Button>
            <Tooltip content="3MF opens directly in Bambu Studio, PrusaSlicer and Cura">
              <Button
                variant="secondary"
                size="md"
                className="flex-1"
                icon={
                  busy === '3mf' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Download size={14} />
                  )
                }
                disabled={busy !== null}
                onClick={() => void download('3mf')}
              >
                3MF
              </Button>
            </Tooltip>
          </div>
          <ul className="space-y-1" aria-label="Fits on these printers">
            {fits.map((f) => (
              <li key={f.printer.id} className="flex items-center gap-1.5 text-[12px]">
                {f.fits ? (
                  <CircleCheck size={13} className="shrink-0 text-success" aria-hidden="true" />
                ) : (
                  <CircleX size={13} className="shrink-0 text-danger" aria-hidden="true" />
                )}
                <span className="text-fg-2">{f.printer.name}</span>
                <span className="ml-auto text-fg-3">
                  {f.fits ? (f.rotated ? 'fits turned 90°' : 'fits') : 'too big'}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-[11.5px] leading-snug text-fg-3">
            The file is flat on the bed and needs no supports. 0.2 mm layers and 15% infill work
            well.
          </p>
        </div>
      </Section>

      <Section title="Drawer layout">
        <Button
          variant="secondary"
          size="md"
          className="w-full"
          icon={<LayoutGrid size={14} />}
          disabled={!layout}
          onClick={place}
        >
          {layout ? `Place in “${layout.name}”` : 'No layout open'}
        </Button>
        <p className="mt-1.5 text-[11.5px] leading-snug text-fg-3">
          Saves the bin and adds it to the grid. You can also drag saved bins in from the Library.
        </p>
      </Section>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Saved bins                                                                 */
/* -------------------------------------------------------------------------- */

function DesignRow({ design, active }: { design: BinDesign; active: boolean }) {
  const openDesign = useDesignStore((s) => s.openDesign);
  const duplicateDesign = useDesignStore((s) => s.duplicateDesign);
  const deleteDesign = useDesignStore((s) => s.deleteDesign);
  const restoreDesign = useDesignStore((s) => s.restoreDesign);
  const dirty = useDesignStore(isDraftDirty);
  const setPrefs = usePrefsStore((s) => s.setPrefs);
  const layout = useActiveLayout();
  const name = designDisplayName(design);

  const open = () => {
    if (active) return;
    const go = () => openDesign(design.id);
    const s = useDesignStore.getState();
    const current = s.draft.designId ? s.designs.find((d) => d.id === s.draft.designId) : null;
    if (dirty && current) {
      confirmAction({
        title: 'Discard unsaved changes?',
        description: `Your changes to “${designDisplayName(current)}” haven’t been saved.`,
        confirmLabel: 'Discard changes',
        tone: 'danger',
        onConfirm: go,
      });
    } else go();
  };

  const remove = () => {
    const index = useDesignStore.getState().designs.findIndex((d) => d.id === design.id);
    deleteDesign(design.id);
    toast.info(`Deleted “${name}”`, 'Bins already placed in layouts stay where they are.', {
      label: 'Undo',
      onClick: () => restoreDesign(design, index),
    });
  };

  return (
    <li
      className={cn(
        'group flex items-center gap-2 rounded-[6px] border px-2 py-1.5 transition-colors',
        active ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-surface-3',
      )}
    >
      <button
        type="button"
        onClick={open}
        aria-current={active ? 'true' : undefined}
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
      >
        <span
          className="h-7 w-1.5 shrink-0 rounded-full"
          style={{ background: binColorVar(design.color) }}
          aria-hidden="true"
        />
        <span className="min-w-0">
          <span className="block truncate text-[12.5px] font-medium text-fg">{name}</span>
          <span className="block truncate text-[11.5px] text-fg-3">
            {describeBinParams(design.params)}
          </span>
        </span>
      </button>
      <Menu
        label={`Actions for ${name}`}
        align="end"
        minWidth={200}
        trigger={(props) => (
          <IconButton
            {...props}
            size="sm"
            label={`More for ${name}`}
            icon={<Ellipsis size={15} />}
          />
        )}
      >
        <MenuItem
          icon={<LayoutGrid />}
          disabled={!layout}
          onSelect={() => {
            setPrefs({ workspace: 'layout' });
            requestAnimationFrame(() => placeDesign(design));
          }}
        >
          Place in layout
        </MenuItem>
        <MenuItem
          icon={<Download />}
          onSelect={() => void downloadPrintFile(design.params, name, 'stl')}
        >
          Download STL
        </MenuItem>
        <MenuItem
          icon={<Download />}
          onSelect={() => void downloadPrintFile(design.params, name, '3mf')}
        >
          Download 3MF
        </MenuItem>
        <MenuItem icon={<Copy />} onSelect={() => duplicateDesign(design.id)}>
          Duplicate
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={<Trash2 />} danger onSelect={remove}>
          Delete
        </MenuItem>
      </Menu>
    </li>
  );
}

function SavedDesigns() {
  const designs = useDesignStore((s) => s.designs);
  const activeId = useDesignStore((s) => s.draft.designId);
  const newDraft = useDesignStore((s) => s.newDraft);
  return (
    <Section
      title={`My bins${designs.length ? ` (${designs.length})` : ''}`}
      actions={
        <Button variant="ghost" size="xs" icon={<Plus size={13} />} onClick={() => newDraft()}>
          New
        </Button>
      }
    >
      {designs.length === 0 ? (
        <p className="text-[12px] leading-snug text-fg-3">
          Bins you save show up here and in the Library. They’re stored in this browser and included
          when you export your layouts.
        </p>
      ) : (
        <ul className="-mx-1 space-y-0.5" aria-label="Saved bins">
          {designs.map((d) => (
            <DesignRow key={d.id} design={d} active={d.id === activeId} />
          ))}
        </ul>
      )}
    </Section>
  );
}

/* -------------------------------------------------------------------------- */
/* Shells                                                                     */
/* -------------------------------------------------------------------------- */

function useDesignSync() {
  useEffect(() => startDesignSync(), []);
}

export default function DesignerView({ variant }: { variant: 'desktop' | 'tablet' | 'mobile' }) {
  useDesignSync();
  if (variant === 'desktop') {
    return (
      <div className="flex min-h-0 flex-1" data-testid="bin-designer">
        <aside
          aria-label="Bin settings"
          className="scroll-thin w-[288px] shrink-0 overflow-y-auto border-r border-line bg-surface"
        >
          <DesignerParams />
        </aside>
        <main className="flex min-w-0 flex-1 flex-col">
          <h1 className="sr-only">Bin designer</h1>
          <Viewport className="flex-1" />
        </main>
        <aside
          aria-label="Save and print"
          className="scroll-thin w-[304px] shrink-0 overflow-y-auto border-l border-line bg-surface"
        >
          <DetailsPanel />
          <SavedDesigns />
        </aside>
      </div>
    );
  }
  if (variant === 'tablet') {
    return (
      <div className="flex min-h-0 flex-1" data-testid="bin-designer">
        <main className="flex min-w-0 flex-1 flex-col">
          <h1 className="sr-only">Bin designer</h1>
          <Viewport className="flex-1" />
        </main>
        <aside
          aria-label="Bin settings"
          className="scroll-thin w-[320px] shrink-0 overflow-y-auto border-l border-line bg-surface"
        >
          <DetailsPanel />
          <DesignerParams />
          <SavedDesigns />
        </aside>
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="bin-designer">
      <h1 className="sr-only">Bin designer</h1>
      <Viewport className="h-[40vh] shrink-0 border-b border-line" />
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto bg-surface">
        <DesignerParams />
        <DetailsPanel />
        <SavedDesigns />
      </div>
    </div>
  );
}
