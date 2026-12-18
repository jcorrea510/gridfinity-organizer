/**
 * The bin designer workspace: parameters, live 3D preview, saving, print files
 * and the list of saved bins. Loaded on demand (it pulls in three.js and the
 * geometry engine).
 */
import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CircleCheck,
  CircleX,
  Copy,
  Download,
  Ellipsis,
  FolderOpen,
  LayoutGrid,
  Loader2,
  Pencil,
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
import { LIMITS } from '@/config/gridfinity';
import { binColorVar } from '@/config/palette';
import {
  binEnvelopeMm,
  binFileName,
  describeBinParams,
  printerFits,
  type BinParams,
} from '@/lib/bin-generator/params';
import { cn } from '@/lib/utils/cn';
import { MOD_LABEL, isEditableTarget, isModKey } from '@/lib/utils/platform';
import { describeBinForScreenReader } from '@/features/designer/binDescription';
import { BinViewport, type ViewPreset, type ViewportStatus } from '@/features/designer/BinViewport';
import { DesignerParams } from '@/features/designer/DesignerParams';
import { downloadPrintFile, type PrintFormat } from '@/features/designer/designActions';
import {
  deleteWithUndo,
  duplicateWithFeedback,
  linkedDesign,
  newDraftGuarded,
  openDesignGuarded,
  placeInLayout,
  revertDraft,
  saveAndPlaceDraft,
  saveDraftAsNewWithFeedback,
  saveDraftWithFeedback,
} from '@/features/designer/draftCommands';
import { GroupLabel, Hint } from '@/features/designer/fields';
import { useBinGeometry } from '@/features/designer/useBinGeometry';
import {
  designDisplayName,
  isDraftDirty,
  startDesignSync,
  useDesignStorageStatus,
  useDesignStore,
} from '@/state/designStore';
import { useActiveLayout } from '@/state/layoutStore';
import { announce } from '@/state/toastStore';
import { useUiStore } from '@/state/uiStore';
import type { BinDesign } from '@/types/design';

const fmt = (v: number) => (Math.round(v * 10) / 10).toLocaleString();

const VIEW_OPTIONS: { preset: ViewPreset; label: string; title: string }[] = [
  { preset: 'iso', label: '3D', title: 'Angled view of the whole bin' },
  { preset: 'front', label: 'Front', title: 'Straight on from the front' },
  { preset: 'top', label: 'Top', title: 'Looking down into the bin' },
  { preset: 'bottom', label: 'Base', title: 'From below, to check the base and holes' },
];

/** True while the draft edits a saved design that still exists. */
const selectIsSaved = (s: Parameters<typeof linkedDesign>[0]) => linkedDesign(s) !== null;

/* -------------------------------------------------------------------------- */
/* Viewport                                                                   */
/* -------------------------------------------------------------------------- */

const toolGroup =
  'flex gap-0.5 rounded-[7px] border border-line bg-surface/90 p-0.5 shadow-sm backdrop-blur';
const toolButton =
  'flex h-7 items-center gap-1 rounded-[5px] px-2 text-[12px] font-medium text-fg-2 hover:bg-surface-3 hover:text-fg aria-pressed:bg-accent-soft aria-pressed:text-accent-text pointer-coarse:h-9 pointer-coarse:px-2.5';

function BuildStatus({
  building,
  error,
  result,
}: Pick<ReturnType<typeof useBinGeometry>, 'building' | 'error' | 'result'>) {
  const g = result?.geometry;
  // `aria-live="off"`: the line changes on every edit, which would be noisy to
  // hear. A quieter live region below says when the preview is ready.
  return (
    <p
      role="status"
      aria-live="off"
      className="flex min-h-[18px] items-center gap-1.5 text-[11.5px] text-fg-2 tabular"
    >
      {building ? (
        <>
          <Loader2 size={12} className="shrink-0 animate-spin" aria-hidden="true" />
          {result ? 'Updating…' : 'Starting the 3D engine…'}
        </>
      ) : error ? (
        <>
          <AlertTriangle size={12} className="shrink-0 text-danger" aria-hidden="true" />
          Couldn’t build these settings
        </>
      ) : g ? (
        <>
          <Check size={12} className="shrink-0 text-success" aria-hidden="true" />
          {g.triangleCount.toLocaleString()} triangles · {fmt(g.volumeMm3 / 1000)} cm³ solid · built
          in {result.ms} ms
        </>
      ) : null}
    </p>
  );
}

function Viewport({ className }: { className?: string }) {
  const params = useDesignStore((s) => s.draft.params);
  const color = useDesignStore((s) => s.draft.color);
  const name = useDesignStore((s) => s.draft.name.trim());
  const { result, building, error, errorKind } = useBinGeometry(params);
  const [section, setSection] = useState(false);
  const [edges, setEdges] = useState(true);
  const [status, setStatus] = useState<ViewportStatus>('ready');
  const [view, setView] = useState<{ preset: ViewPreset; nonce: number }>({
    preset: 'iso',
    nonce: 0,
  });
  const descriptionId = useId();
  const env = binEnvelopeMm(params);
  const show3d = status === 'ready';
  // Said once when the first mesh is ready; errors use their own alert.
  const announcement =
    status !== 'ready'
      ? ''
      : result
        ? '3D preview ready.'
        : building
          ? 'Loading the 3D preview…'
          : '';

  return (
    <div
      className={cn(
        '@container relative min-h-0 overflow-hidden bg-[radial-gradient(ellipse_at_50%_35%,var(--surface)_0%,var(--canvas-bg)_75%)]',
        className,
      )}
    >
      <BinViewport
        mesh={result?.geometry.preview ?? null}
        color={binColorVar(color)}
        section={section}
        showEdges={edges}
        view={view}
        label={`3D preview of ${name ? `“${name}”` : 'the bin'}`}
        describedBy={descriptionId}
        onStatusChange={setStatus}
        className="absolute inset-0"
      />
      <p id={descriptionId} className="sr-only">
        {describeBinForScreenReader(params)} Drag to rotate, scroll or pinch to zoom, right-drag to
        pan, or use the camera view buttons.
      </p>
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      {/* Size readout and build status */}
      <div className="pointer-events-none absolute top-3 left-3 flex max-w-[calc(100%-1.5rem)] flex-col items-start gap-1.5">
        <div className="rounded-[6px] border border-line bg-surface/90 px-2.5 py-1.5 shadow-sm backdrop-blur">
          <p className="text-[13px] font-semibold text-fg tabular" data-testid="designer-size">
            {fmt(env.widthMm)} × {fmt(env.depthMm)} × {fmt(env.heightMm)} mm
          </p>
          <p className="text-[11.5px] text-fg-2 tabular">
            {params.gridX} × {params.gridY} grid · {params.heightUnits}U
            {params.stackingLip && !params.solid ? ' + lip' : ''}
          </p>
        </div>
        <BuildStatus building={building} error={error} result={result} />
      </div>

      {/* View tools: top right when there's room, a bottom bar when narrow. */}
      {show3d && (
        <div className="absolute inset-x-2 bottom-2 flex items-end justify-between gap-2 @md:inset-x-auto @md:top-3 @md:right-3 @md:bottom-auto @md:flex-col @md:items-end @md:gap-1.5">
          <div role="group" aria-label="Camera view" className={toolGroup}>
            {VIEW_OPTIONS.map((o) => (
              <button
                key={o.preset}
                type="button"
                className={toolButton}
                title={o.title}
                aria-label={`${o.label} view`}
                onClick={() => setView((v) => ({ preset: o.preset, nonce: v.nonce + 1 }))}
              >
                {o.label}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Display" className={toolGroup}>
            <button
              type="button"
              className={toolButton}
              aria-pressed={section}
              title="Cut the bin in half to see inside"
              onClick={() => setSection((s) => !s)}
            >
              <Scissors size={13} aria-hidden="true" />
              <span className="@max-sm:sr-only">Cut view</span>
            </button>
            <button
              type="button"
              className={toolButton}
              aria-pressed={edges}
              title="Outline the edges"
              onClick={() => setEdges((s) => !s)}
            >
              <Spline size={13} aria-hidden="true" />
              <span className="@max-sm:sr-only">Edges</span>
            </button>
          </div>
        </div>
      )}

      {show3d && (
        <p className="pointer-events-none absolute bottom-3 left-3 hidden text-[11px] text-fg-2 @md:block">
          <span className="pointer-coarse:hidden">
            Drag to turn · scroll to zoom · right-drag to pan
          </span>
          <span className="hidden pointer-coarse:inline">
            Drag to turn · pinch to zoom · two fingers to pan
          </span>
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="absolute inset-x-3 bottom-14 mx-auto flex max-w-md items-start gap-2 rounded-[8px] border border-danger/30 bg-surface px-3 py-2 text-[12.5px] leading-snug text-fg shadow-md @md:bottom-10"
        >
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
          <span>
            Couldn’t build this bin. {error}{' '}
            {result
              ? 'The preview shows the last version that worked. '
              : 'Change a setting to try again. '}
            {/* Only bad settings are helped by changing the bin's shape. */}
            {errorKind !== 'engine' &&
              'Fewer compartments or thinner walls and dividers usually help.'}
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
  const saved = useDesignStore(selectIsSaved);
  // Set when the browser refused to store saved bins (e.g. storage is full).
  const storageError = useDesignStorageStatus((s) => s.error);
  if (!saved) {
    return (
      <span
        className="text-[11.5px] text-fg-3"
        title="Your work in progress stays in this browser. Save it to add it to My bins and the Library."
      >
        Not saved yet
      </span>
    );
  }
  if (!dirty && storageError) {
    return (
      <span
        className="flex items-center gap-1 text-[11.5px] font-medium text-warning"
        title={storageError}
      >
        <AlertTriangle size={12} aria-hidden="true" /> Saved in this tab only
      </span>
    );
  }
  if (!dirty) {
    return (
      <span className="flex items-center gap-1 text-[11.5px] text-success">
        <Check size={12} aria-hidden="true" /> Saved
      </span>
    );
  }
  return (
    <>
      <span className="text-[11.5px] font-medium text-warning">Unsaved changes</span>
      <Button variant="ghost" size="xs" onClick={revertDraft} className="ml-1">
        Revert
      </Button>
    </>
  );
}

function DownloadButtons({ params, name }: { params: BinParams; name: string }) {
  const [busy, setBusy] = useState<PrintFormat | null>(null);
  const download = async (format: PrintFormat) => {
    setBusy(format);
    try {
      if (await downloadPrintFile(params, name, format)) {
        announce(`Downloaded ${binFileName(params, name, format)}.`);
      }
    } finally {
      setBusy(null);
    }
  };
  const icon = (format: PrintFormat) =>
    busy === format ? (
      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
    ) : (
      <Download size={14} aria-hidden="true" />
    );
  return (
    <div>
      <GroupLabel>Download print file</GroupLabel>
      <div role="group" aria-label="Download print file" className="flex gap-2">
        <Button
          variant="secondary"
          size="md"
          className="flex-1"
          icon={icon('stl')}
          aria-busy={busy === 'stl' || undefined}
          disabled={busy !== null}
          onClick={() => void download('stl')}
        >
          STL
        </Button>
        <Tooltip
          content="3MF opens directly in Bambu Studio, PrusaSlicer and Cura"
          className="flex-1"
        >
          <Button
            variant="secondary"
            size="md"
            className="w-full"
            icon={icon('3mf')}
            aria-busy={busy === '3mf' || undefined}
            disabled={busy !== null}
            onClick={() => void download('3mf')}
          >
            3MF
          </Button>
        </Tooltip>
      </div>
    </div>
  );
}

function DetailsPanel() {
  const draft = useDesignStore((s) => s.draft);
  const setDetails = useDesignStore((s) => s.setDraftDetails);
  const dirty = useDesignStore(isDraftDirty);
  const isSaved = useDesignStore(selectIsSaved);
  const layout = useActiveLayout();
  const nameId = useId();
  const notesId = useId();
  const fits = printerFits(draft.params);
  const placeholder = describeBinParams(draft.params);

  const placeHint = !isSaved
    ? 'Saves this bin to My bins, then adds it to the layout.'
    : dirty
      ? 'Saves your changes first. Bins of this design already in layouts get the new shape in their print files.'
      : 'Adds it to the layout. You can also drag saved bins in from the Library.';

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
              maxLength={LIMITS.maxNameLength}
              autoComplete="off"
              enterKeyHint="done"
              onChange={(e) => setDetails({ name: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  saveDraftWithFeedback();
                }
              }}
            />
          </div>
          <div>
            <GroupLabel>Colour</GroupLabel>
            <ColorPicker value={draft.color} onChange={(c) => setDetails({ color: c })} />
          </div>
          <div>
            <FieldLabel htmlFor={notesId}>Notes</FieldLabel>
            <TextArea
              id={notesId}
              rows={2}
              value={draft.notes}
              maxLength={LIMITS.maxTextLength}
              placeholder="What goes in it, filament, print settings…"
              onChange={(e) => setDetails({ notes: e.target.value })}
            />
          </div>
          <div className="flex gap-2">
            <Tooltip
              content={isSaved ? 'Save changes' : 'Save to My bins'}
              shortcut={`${MOD_LABEL} S`}
              className="flex-1"
            >
              <Button
                variant="primary"
                size="md"
                icon={<Save size={14} aria-hidden="true" />}
                className="w-full"
                aria-keyshortcuts={MOD_LABEL === '⌘' ? 'Meta+S' : 'Control+S'}
                disabled={isSaved && !dirty}
                onClick={() => saveDraftWithFeedback()}
              >
                {isSaved ? 'Save changes' : 'Save bin'}
              </Button>
            </Tooltip>
            {isSaved && (
              <Tooltip content="Keep the saved bin as it is and save this as another one">
                <Button
                  variant="secondary"
                  size="md"
                  icon={<Copy size={14} aria-hidden="true" />}
                  onClick={() => saveDraftAsNewWithFeedback()}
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
          <DownloadButtons params={draft.params} name={draft.name} />
          <ul className="space-y-1" aria-label="Fits on these printers">
            {fits.map((f) => (
              <li key={f.printer.id} className="flex items-center gap-1.5 text-[12px]">
                {f.fits ? (
                  <CircleCheck size={13} className="shrink-0 text-success" aria-hidden="true" />
                ) : (
                  <CircleX size={13} className="shrink-0 text-danger" aria-hidden="true" />
                )}
                <span className="min-w-0 truncate text-fg-2">{f.printer.name}</span>
                <span
                  className={cn(
                    'ml-auto shrink-0 whitespace-nowrap',
                    f.fits ? 'text-fg-3' : 'font-medium text-danger',
                  )}
                >
                  <span className="sr-only">: </span>
                  {f.fits ? (f.rotated ? 'Fits turned 90°' : 'Fits') : 'Too big'}
                </span>
              </li>
            ))}
          </ul>
          <Hint>
            The file sits flat on the bed and needs no supports. 0.2 mm layers and 15% infill work
            well.
          </Hint>
        </div>
      </Section>

      <Section title="Drawer layout">
        <div className="space-y-1.5">
          <Button
            variant="secondary"
            size="md"
            className="w-full min-w-0"
            icon={<LayoutGrid size={14} aria-hidden="true" />}
            disabled={!layout}
            title={layout ? `Place in “${layout.name}”` : undefined}
            onClick={saveAndPlaceDraft}
          >
            <span className="min-w-0 truncate">
              {layout ? `Place in “${layout.name}”` : 'No layout open'}
            </span>
          </Button>
          <Hint>{layout ? placeHint : 'Open or create a drawer layout to place bins in it.'}</Hint>
        </div>
      </Section>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Saved bins                                                                 */
/* -------------------------------------------------------------------------- */

function RenameField({ design, onDone }: { design: BinDesign; onDone: () => void }) {
  const renameDesign = useDesignStore((s) => s.renameDesign);
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    const value = ref.current?.value ?? design.name;
    if (commit && value.trim() !== design.name) {
      renameDesign(design.id, value);
      announce(`Renamed to “${value.trim() || describeBinParams(design.params)}”.`);
    }
    onDone();
  };
  return (
    <Input
      ref={ref}
      defaultValue={design.name}
      placeholder={describeBinParams(design.params)}
      aria-label={`Rename ${designDisplayName(design)}`}
      maxLength={LIMITS.maxNameLength}
      autoComplete="off"
      enterKeyHint="done"
      className="flex-1"
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          finish(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(false);
        }
      }}
    />
  );
}

function DesignRow({
  design,
  active,
  onDelete,
}: {
  design: BinDesign;
  active: boolean;
  onDelete: (design: BinDesign) => void;
}) {
  const unsaved = useDesignStore((s) => active && isDraftDirty(s));
  const layout = useActiveLayout();
  const [renaming, setRenaming] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const name = designDisplayName(design);
  const details = describeBinParams(design.params);

  const stopRenaming = () => {
    setRenaming(false);
    requestAnimationFrame(() => openRef.current?.focus());
  };

  return (
    <li
      className={cn(
        'group flex items-center gap-2 rounded-[6px] border px-2 py-1.5 transition-colors',
        active ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-surface-3',
      )}
    >
      {renaming ? (
        <RenameField design={design} onDone={stopRenaming} />
      ) : (
        <button
          ref={openRef}
          type="button"
          data-design-id={design.id}
          onClick={() => openDesignGuarded(design.id)}
          aria-current={active ? 'true' : undefined}
          title={active ? `${name} (open)` : `Open ${name}`}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-[4px] text-left"
        >
          <span
            className="h-7 w-1.5 shrink-0 rounded-full"
            style={{ background: binColorVar(design.color) }}
            aria-hidden="true"
          />
          <span className="min-w-0">
            <span className="block truncate text-[12.5px] font-medium text-fg">{name}</span>
            <span
              className={cn(
                'block truncate text-[11.5px]',
                active ? 'text-fg-2' : 'text-fg-3 group-hover:text-fg-2',
              )}
            >
              {unsaved ? <span className="font-medium text-warning">Unsaved · </span> : null}
              {details}
            </span>
          </span>
        </button>
      )}
      <Menu
        label={`Actions for ${name}`}
        align="end"
        minWidth={200}
        trigger={(props) => (
          <IconButton
            {...props}
            size="sm"
            label={`More for ${name}`}
            icon={<Ellipsis size={15} aria-hidden="true" />}
            className="pointer-coarse:h-9 pointer-coarse:w-9"
          />
        )}
      >
        {!active && (
          <MenuItem icon={<FolderOpen />} onSelect={() => openDesignGuarded(design.id)}>
            Open
          </MenuItem>
        )}
        <MenuItem icon={<Pencil />} onSelect={() => setRenaming(true)}>
          Rename
        </MenuItem>
        <MenuItem icon={<Copy />} onSelect={() => duplicateWithFeedback(design.id)}>
          Duplicate
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          icon={<LayoutGrid />}
          disabled={!layout}
          description={layout ? `In “${layout.name}”` : 'No layout open'}
          onSelect={() => placeInLayout(design)}
        >
          Place in layout
        </MenuItem>
        <MenuItem
          icon={<Download />}
          onSelect={() => void downloadPrintFile(design.params, design.name, 'stl')}
        >
          Download STL
        </MenuItem>
        <MenuItem
          icon={<Download />}
          onSelect={() => void downloadPrintFile(design.params, design.name, '3mf')}
        >
          Download 3MF
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={<Trash2 />} danger onSelect={() => onDelete(design)}>
          Delete
        </MenuItem>
      </Menu>
    </li>
  );
}

function SavedDesigns() {
  const designs = useDesignStore((s) => s.designs);
  const activeId = useDesignStore((s) => s.draft.designId);
  const listRef = useRef<HTMLUListElement>(null);
  const newRef = useRef<HTMLButtonElement>(null);

  const remove = (design: BinDesign) => {
    const index = designs.findIndex((d) => d.id === design.id);
    deleteWithUndo(design);
    // The menu returns focus to its trigger, which is gone: move it to the
    // row that took this one's place, or to "New" when the list is empty.
    requestAnimationFrame(() => {
      const rows = listRef.current?.querySelectorAll<HTMLButtonElement>('[data-design-id]');
      const next = rows?.[Math.min(index, rows.length - 1)];
      (next ?? newRef.current)?.focus();
    });
  };

  return (
    <Section
      title={`My bins${designs.length ? ` (${designs.length})` : ''}`}
      actions={
        <Button
          ref={newRef}
          variant="ghost"
          size="xs"
          icon={<Plus size={13} aria-hidden="true" />}
          aria-label="New bin"
          onClick={() => newDraftGuarded()}
        >
          New
        </Button>
      }
    >
      {designs.length === 0 ? (
        <Hint>
          Bins you save show up here and in the Library. They’re stored in this browser and included
          when you export your layouts.
        </Hint>
      ) : (
        <ul ref={listRef} className="-mx-1 space-y-0.5" aria-label="Saved bins">
          {designs.map((d) => (
            <DesignRow key={d.id} design={d} active={d.id === activeId} onDelete={remove} />
          ))}
        </ul>
      )}
    </Section>
  );
}

/* -------------------------------------------------------------------------- */
/* Shells                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * ⌘/Ctrl+S saves the draft and ⌘/Ctrl+Shift+S saves it as a new bin, also
 * while typing in a field. Runs in the capture phase so the app-wide shortcut
 * handler (which only shows a hint in the designer) sees it as handled.
 */
function useSaveShortcut() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.altKey || !isModKey(e)) return;
      if (e.key.toLowerCase() !== 's') return;
      const ui = useUiStore.getState();
      if (ui.dialog || ui.confirm) return;
      e.preventDefault();
      // Commit a number being typed into a stepper before saving.
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && isEditableTarget(active)) {
        active.blur();
        active.focus();
      }
      const saved = selectIsSaved(useDesignStore.getState());
      if (e.shiftKey && saved) saveDraftAsNewWithFeedback();
      else saveDraftWithFeedback();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
}

function PanelHeading({ children }: { children: string }) {
  return <h2 className="sr-only">{children}</h2>;
}

export default function DesignerView({ variant }: { variant: 'desktop' | 'tablet' | 'mobile' }) {
  useEffect(() => startDesignSync(), []);
  useSaveShortcut();

  if (variant === 'desktop') {
    return (
      <div className="flex min-h-0 flex-1" data-testid="bin-designer">
        <aside
          aria-label="Bin settings"
          className="scroll-thin w-[288px] shrink-0 overflow-y-auto border-r border-line bg-surface"
        >
          <PanelHeading>Bin settings</PanelHeading>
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
          <PanelHeading>Save and print</PanelHeading>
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
          className="scroll-thin w-[320px] shrink-0 overflow-x-hidden overflow-y-auto border-l border-line bg-surface"
        >
          <PanelHeading>Bin settings</PanelHeading>
          <DetailsPanel />
          <DesignerParams />
          <SavedDesigns />
        </aside>
      </div>
    );
  }
  return (
    <main className="flex min-h-0 flex-1 flex-col" data-testid="bin-designer">
      <h1 className="sr-only">Bin designer</h1>
      <Viewport className="h-[clamp(220px,40svh,420px)] shrink-0 border-b border-line" />
      <div className="scroll-thin min-h-0 flex-1 overflow-x-hidden overflow-y-auto bg-surface">
        <PanelHeading>Bin settings</PanelHeading>
        <DesignerParams />
        <PanelHeading>Save and print</PanelHeading>
        <DetailsPanel />
        <SavedDesigns />
      </div>
    </main>
  );
}
