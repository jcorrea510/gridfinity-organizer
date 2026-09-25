import { useId, useRef } from 'react';
import { cn } from '@/lib/utils/cn';
import { BinListPanel } from '@/features/bins/BinListPanel';
import { LayoutPanel } from '@/features/layout-panel/LayoutPanel';
import { LibraryPanel } from '@/features/library/LibraryPanel';
import { useActiveLayout } from '@/state/layoutStore';
import { type LeftPanelTab, usePrefsStore } from '@/state/prefsStore';

const TABS: { id: LeftPanelTab; label: string }[] = [
  { id: 'library', label: 'Library' },
  { id: 'bins', label: 'Bins' },
  { id: 'layout', label: 'Layout' },
];

/** Tabbed left sidebar: bin library, bin search/list, layout settings. */
export function LeftPanel({ onAction }: { onAction?: () => void }) {
  const tab = usePrefsStore((s) => s.leftTab);
  const setPrefs = usePrefsStore((s) => s.setPrefs);
  const binCount = useActiveLayout()?.bins.length ?? 0;
  const baseId = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = TABS.findIndex((t) => t.id === tab);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        role="tablist"
        aria-label="Sidebar"
        className="flex shrink-0 gap-1 border-b border-line px-2 pt-2"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          const next = (index + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
          setPrefs({ leftTab: TABS[next]!.id });
          tabRefs.current[next]?.focus();
        }}
      >
        {TABS.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${baseId}-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`${baseId}-panel`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setPrefs({ leftTab: t.id })}
            className={cn(
              '-mb-px flex h-8 items-center gap-1.5 border-b-2 px-2 text-[12.5px] font-medium transition-colors',
              tab === t.id ? 'border-accent text-fg' : 'border-transparent text-fg-3 hover:text-fg',
            )}
          >
            {t.label}
            {t.id === 'bins' && binCount > 0 && (
              <span className="rounded-[3px] bg-surface-3 px-1 text-[10.5px] text-fg-3 tabular">
                {binCount}
              </span>
            )}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${tab}`}
        className={cn(
          'min-h-0 flex-1',
          tab === 'bins' ? 'flex flex-col' : 'scroll-thin overflow-y-auto',
        )}
      >
        {tab === 'library' && <LibraryPanel onAdd={onAction} />}
        {tab === 'bins' && <BinListPanel onSelect={onAction} />}
        {tab === 'layout' && <LayoutPanel />}
      </div>
    </div>
  );
}
