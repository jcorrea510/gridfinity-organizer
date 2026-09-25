import {
  LayoutGrid,
  List,
  Plus,
  SlidersHorizontal,
  CopyPlus,
  RotateCw,
  Trash2,
  PencilLine,
} from 'lucide-react';
import { binDisplayName } from '@/lib/layout/factory';
import { cn } from '@/lib/utils/cn';
import { deleteSelection, duplicateSelection, rotateSelection } from '@/state/commands';
import { useActiveLayout, useLayoutStore } from '@/state/layoutStore';
import { type MobilePanel, useUiStore } from '@/state/uiStore';

const ITEMS: { id: Exclude<MobilePanel, null>; label: string; icon: React.ReactNode }[] = [
  { id: 'library', label: 'Add', icon: <Plus size={18} /> },
  { id: 'bins', label: 'Bins', icon: <List size={18} /> },
  { id: 'layout', label: 'Layout', icon: <LayoutGrid size={18} /> },
  { id: 'inspector', label: 'Details', icon: <SlidersHorizontal size={18} /> },
];

/** Quick actions for the current selection, shown above the bottom bar on phones. */
export function MobileSelectionBar() {
  const layout = useActiveLayout();
  const selection = useLayoutStore((s) => s.selection);
  const setPanel = useUiStore((s) => s.setMobilePanel);
  if (!layout || selection.length === 0) return null;
  const bin = selection.length === 1 ? layout.bins.find((b) => b.id === selection[0]) : null;
  const action =
    'flex h-9 w-9 items-center justify-center rounded-[6px] text-fg-2 active:bg-surface-3';
  return (
    <div className="pointer-events-auto mx-2 mb-2 flex items-center gap-1 rounded-[10px] border border-line bg-surface px-2 py-1 shadow-lg">
      <button
        type="button"
        className="min-w-0 flex-1 px-1 text-left"
        onClick={() => setPanel('inspector')}
      >
        <span className="block truncate text-[13px] font-medium text-fg">
          {bin ? binDisplayName(bin) : `${selection.length} bins selected`}
        </span>
        {bin && (
          <span className="block text-[11.5px] text-fg-3 tabular">
            {bin.w}×{bin.d} · {bin.h}U · {bin.x}, {bin.y}
          </span>
        )}
      </button>
      <button
        type="button"
        aria-label="Edit details"
        className={action}
        onClick={() => setPanel('inspector')}
      >
        <PencilLine size={17} />
      </button>
      <button type="button" aria-label="Rotate" className={action} onClick={rotateSelection}>
        <RotateCw size={17} />
      </button>
      <button type="button" aria-label="Duplicate" className={action} onClick={duplicateSelection}>
        <CopyPlus size={17} />
      </button>
      <button
        type="button"
        aria-label="Delete"
        className={cn(action, 'text-danger')}
        onClick={deleteSelection}
      >
        <Trash2 size={17} />
      </button>
    </div>
  );
}

export function MobileNav() {
  const panel = useUiStore((s) => s.mobilePanel);
  const setPanel = useUiStore((s) => s.setMobilePanel);
  const count = useLayoutStore((s) => s.selection.length);
  return (
    <nav
      aria-label="Panels"
      className="flex shrink-0 items-stretch border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      {ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={panel === item.id}
          onClick={() => setPanel(panel === item.id ? null : item.id)}
          className={cn(
            'relative flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
            panel === item.id ? 'text-accent-text' : 'text-fg-3',
          )}
        >
          {item.icon}
          {item.label}
          {item.id === 'inspector' && count > 0 && (
            <span className="absolute top-1.5 left-1/2 ml-2 min-w-4 rounded-full bg-accent px-1 text-[10px] leading-4 font-semibold text-on-accent">
              {count}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}
