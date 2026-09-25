import { useId, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FolderOpen,
  LayoutTemplate,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { FieldLabel, Input, NumberStepper } from '@/components/ui/Field';
import { DEFAULT_LAYOUT_SIZE, LIMITS } from '@/config/gridfinity';
import { TEMPLATES } from '@/data/templates';
import { describeGridFootprint } from '@/lib/gridfinity/measurement';
import { cn } from '@/lib/utils/cn';
import { formatRelativeTime } from '@/lib/utils/time';
import {
  createLayoutFromTemplate,
  deleteLayout,
  duplicateLayout,
  fitView,
  switchLayout,
} from '@/state/commands';
import { exportLayouts } from '@/state/io';
import { useLayoutStore } from '@/state/layoutStore';
import { useMeasurementPrefs } from '@/state/prefsStore';
import { useUiStore } from '@/state/uiStore';
import type { Layout } from '@/types/layout';

function LayoutRow({ layout, active }: { layout: Layout; active: boolean }) {
  const prefs = useMeasurementPrefs();
  const rename = useLayoutStore((s) => s.renameLayout);
  const closeDialog = useUiStore((s) => s.closeDialog);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(layout.name);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  const commit = () => {
    const result = rename(layout.id, name);
    if (result.ok) {
      setEditing(false);
      setError(null);
    } else setError(result.error);
  };

  return (
    <li
      className={cn(
        'group rounded-[6px] border px-3 py-2 transition-colors',
        active ? 'border-accent/50 bg-accent-soft' : 'border-line hover:border-line-strong',
      )}
    >
      <div className="flex items-center gap-2">
        {editing ? (
          <div className="min-w-0 flex-1">
            <label htmlFor={inputId} className="sr-only">
              Layout name
            </label>
            <div className="flex items-center gap-1">
              <Input
                id={inputId}
                autoFocus
                value={name}
                maxLength={LIMITS.maxNameLength}
                aria-invalid={error ? true : undefined}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commit();
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    setEditing(false);
                    setName(layout.name);
                    setError(null);
                  }
                }}
              />
              <IconButton label="Save name" icon={<Check size={14} />} onClick={commit} />
              <IconButton
                label="Cancel rename"
                icon={<X size={14} />}
                onClick={() => {
                  setEditing(false);
                  setName(layout.name);
                  setError(null);
                }}
              />
            </div>
            {error && (
              <p className="mt-1 text-[11.5px] text-danger" role="alert">
                {error}
              </p>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="min-w-0 flex-1 text-left"
            onClick={() => {
              switchLayout(layout.id);
              closeDialog();
            }}
          >
            <span className="flex items-center gap-2">
              <span className="truncate text-[13px] font-medium text-fg">{layout.name}</span>
              {active && (
                <span className="rounded-[3px] bg-accent px-1 py-px text-[10px] font-semibold text-on-accent">
                  OPEN
                </span>
              )}
            </span>
            <span className="mt-0.5 block truncate text-[11.5px] text-fg-3 tabular">
              {describeGridFootprint(layout.grid.cols, layout.grid.rows, prefs)} ·{' '}
              {layout.bins.length} {layout.bins.length === 1 ? 'bin' : 'bins'} · edited{' '}
              {formatRelativeTime(layout.updatedAt)}
            </span>
          </button>
        )}
        {!editing && (
          <div className="flex shrink-0 items-center gap-0.5 opacity-70 group-focus-within:opacity-100 group-hover:opacity-100">
            <IconButton
              label="Open"
              icon={<FolderOpen size={14} />}
              onClick={() => {
                switchLayout(layout.id);
                closeDialog();
              }}
            />
            <IconButton
              label="Rename"
              icon={<Pencil size={14} />}
              onClick={() => setEditing(true)}
            />
            <IconButton
              label="Duplicate"
              icon={<Copy size={14} />}
              onClick={() => duplicateLayout(layout.id)}
            />
            <IconButton
              label="Export as JSON"
              icon={<Download size={14} />}
              onClick={() => exportLayouts([layout.id])}
            />
            <IconButton
              label="Delete"
              variant="danger-ghost"
              icon={<Trash2 size={14} />}
              onClick={() => deleteLayout(layout.id)}
            />
          </div>
        )}
      </div>
    </li>
  );
}

export function LayoutManagerDialog() {
  const open = useUiStore((s) => s.dialog === 'layouts');
  const close = useUiStore((s) => s.closeDialog);
  const order = useLayoutStore((s) => s.order);
  const layouts = useLayoutStore((s) => s.layouts);
  const activeId = useLayoutStore((s) => s.activeId);
  const [name, setName] = useState('');
  const [cols, setCols] = useState<number>(DEFAULT_LAYOUT_SIZE.cols);
  const [rows, setRows] = useState<number>(DEFAULT_LAYOUT_SIZE.rows);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();
  const prefs = useMeasurementPrefs();

  const create = () => {
    const store = useLayoutStore.getState();
    const result = store.createLayout(name.trim() || undefined, { grid: { cols, rows } });
    if (!result.ok) return setError(result.error);
    setName('');
    setError(null);
    close();
    requestAnimationFrame(fitView);
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Layouts"
      description="Each layout has its own grid, bins and settings. Everything is saved in this browser automatically."
      width={600}
    >
      <form
        className="rounded-[7px] border border-line bg-surface-2 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
      >
        <p className="mb-2 text-[12px] font-semibold text-fg">New layout</p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[180px] flex-1">
            <FieldLabel htmlFor={nameId}>Name</FieldLabel>
            <Input
              id={nameId}
              value={name}
              maxLength={LIMITS.maxNameLength}
              placeholder="e.g. Electronics drawer"
              aria-invalid={error ? true : undefined}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
            />
          </div>
          <NumberStepper
            label="Width"
            value={cols}
            min={1}
            max={LIMITS.maxLayoutUnits}
            suffix="U"
            onChange={setCols}
            className="w-[96px]"
          />
          <NumberStepper
            label="Depth"
            value={rows}
            min={1}
            max={LIMITS.maxLayoutUnits}
            suffix="U"
            onChange={setRows}
            className="w-[96px]"
          />
          <Button type="submit" variant="primary" icon={<Plus size={14} />}>
            Create
          </Button>
        </div>
        <p className="mt-1.5 text-[11.5px] text-fg-3 tabular">
          {describeGridFootprint(cols, rows, { ...prefs, mode: 'both' })}
        </p>
        {error && (
          <p className="mt-1.5 text-[11.5px] text-danger" role="alert">
            {error}
          </p>
        )}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11.5px] text-fg-3">Or start from an example:</span>
          {TEMPLATES.map((t) => (
            <Button
              key={t.id}
              size="xs"
              icon={<LayoutTemplate size={12} />}
              onClick={() => {
                createLayoutFromTemplate(t.build());
                close();
              }}
            >
              {t.name}
            </Button>
          ))}
        </div>
      </form>

      <div className="mt-4 mb-2 flex items-center justify-between">
        <p className="text-[12px] font-semibold text-fg">
          Your layouts <span className="font-normal text-fg-3">({order.length})</span>
        </p>
        <Button
          size="xs"
          variant="ghost"
          icon={<Download size={12} />}
          onClick={() => exportLayouts('all')}
        >
          Export all
        </Button>
      </div>
      <ul className="space-y-1.5">
        {order.map((id) => {
          const l = layouts[id];
          return l ? <LayoutRow key={id} layout={l} active={id === activeId} /> : null;
        })}
      </ul>
    </Dialog>
  );
}
