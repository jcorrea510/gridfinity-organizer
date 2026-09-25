import { ChevronDown, Copy, FolderCog, LayoutTemplate, Plus } from 'lucide-react';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '@/components/ui/Menu';
import { TEMPLATES } from '@/data/templates';
import { cn } from '@/lib/utils/cn';
import {
  createLayout,
  createLayoutFromTemplate,
  duplicateLayout,
  switchLayout,
} from '@/state/commands';
import { useLayoutStore } from '@/state/layoutStore';
import { useUiStore } from '@/state/uiStore';

export function LayoutSwitcher({ className }: { className?: string }) {
  const order = useLayoutStore((s) => s.order);
  const layouts = useLayoutStore((s) => s.layouts);
  const activeId = useLayoutStore((s) => s.activeId);
  const openDialog = useUiStore((s) => s.openDialog);
  const active = activeId ? layouts[activeId] : null;

  return (
    <Menu
      label="Layouts"
      minWidth={260}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label={`Current layout: ${active?.name ?? 'none'}. Switch layout`}
          className={cn(
            'flex h-8 max-w-[260px] min-w-0 items-center gap-1.5 rounded-[6px] px-2 text-left hover:bg-surface-3 aria-expanded:bg-surface-3',
            className,
          )}
        >
          <span className="min-w-0 truncate text-[13px] font-semibold text-fg">{active?.name}</span>
          <ChevronDown size={14} className="shrink-0 text-fg-3" aria-hidden="true" />
        </button>
      )}
    >
      <MenuLabel>Layouts</MenuLabel>
      {order.map((id) => {
        const l = layouts[id];
        if (!l) return null;
        return (
          <MenuItem
            key={id}
            checked={id === activeId}
            onSelect={() => switchLayout(id)}
            description={`${l.grid.cols} × ${l.grid.rows} · ${l.bins.length} ${l.bins.length === 1 ? 'bin' : 'bins'}`}
          >
            {l.name}
          </MenuItem>
        );
      })}
      <MenuSeparator />
      <MenuItem icon={<Plus />} onSelect={() => createLayout()}>
        New layout
      </MenuItem>
      {activeId && (
        <MenuItem icon={<Copy />} onSelect={() => duplicateLayout(activeId)}>
          Duplicate “{active?.name}”
        </MenuItem>
      )}
      <MenuItem icon={<FolderCog />} onSelect={() => openDialog('layouts')}>
        Manage layouts…
      </MenuItem>
      <MenuSeparator />
      <MenuLabel>Start from an example</MenuLabel>
      {TEMPLATES.map((t) => (
        <MenuItem
          key={t.id}
          icon={<LayoutTemplate />}
          onSelect={() => createLayoutFromTemplate(t.build())}
          description={t.description}
        >
          {t.name}
        </MenuItem>
      ))}
    </Menu>
  );
}
