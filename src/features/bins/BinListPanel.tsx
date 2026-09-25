import { useDeferredValue, useMemo, useState } from 'react';
import { PackageOpen, Search, X } from 'lucide-react';
import { binColorVar } from '@/config/palette';
import {
  collectCategories,
  collectTags,
  filterBins,
  isFilterActive,
  sortBinsByPosition,
} from '@/lib/layout/search';
import { cn } from '@/lib/utils/cn';
import { focusBin } from '@/state/commands';
import { useActiveLayout, useLayoutStore } from '@/state/layoutStore';
import { useViewStore } from '@/state/viewStore';
import type { Bin } from '@/types/layout';

const PAGE = 250;

function Chip({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-6 max-w-full items-center gap-1 rounded-[4px] border px-1.5 text-[11.5px] font-medium transition-colors',
        active
          ? 'border-accent bg-accent-soft text-accent-text'
          : 'border-line text-fg-2 hover:border-line-strong hover:text-fg',
      )}
    >
      <span className="truncate">{label}</span>
      <span className={cn('tabular', active ? 'text-accent-text/70' : 'text-fg-3')}>{count}</span>
    </button>
  );
}

function BinRow({
  bin,
  selected,
  onSelect,
}: {
  bin: Bin;
  selected: boolean;
  onSelect?: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={(e) => {
          focusBin(bin.id, e.shiftKey || e.metaKey || e.ctrlKey);
          onSelect?.();
        }}
        className={cn(
          'flex w-full items-start gap-2 rounded-[5px] px-2 py-1.5 text-left transition-colors',
          selected ? 'bg-accent-soft' : 'hover:bg-surface-3',
        )}
      >
        <span
          className="mt-[5px] h-2 w-2 shrink-0 rounded-full"
          style={{
            background: bin.color === 'neutral' ? 'var(--border-strong)' : binColorVar(bin.color),
          }}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              'block truncate text-[12.5px] font-medium',
              bin.name ? 'text-fg' : 'text-fg-3 italic',
            )}
          >
            {bin.name || 'Untitled bin'}
          </span>
          {bin.contents && (
            <span className="block truncate text-[11.5px] text-fg-3">{bin.contents}</span>
          )}
        </span>
        <span className="shrink-0 text-right text-[11px] leading-tight text-fg-3 tabular">
          {bin.w}×{bin.d} · {bin.h}U
          <br />
          <span className="text-fg-3/80">
            {bin.x}, {bin.y}
          </span>
        </span>
      </button>
    </li>
  );
}

/** @param onSelect called after a bin is picked (used to close mobile sheets). */
export function BinListPanel({ onSelect }: { onSelect?: () => void } = {}) {
  const layout = useActiveLayout();
  const selection = useLayoutStore((s) => s.selection);
  const filter = useViewStore((s) => s.filter);
  const setFilter = useViewStore((s) => s.setFilter);
  const clearFilter = useViewStore((s) => s.clearFilter);
  const [limit, setLimit] = useState(PAGE);
  const deferredFilter = useDeferredValue(filter);

  const bins = layout?.bins;
  const categories = useMemo(() => (bins ? collectCategories(bins) : []), [bins]);
  const tags = useMemo(() => (bins ? collectTags(bins) : []), [bins]);
  const results = useMemo(
    () => (bins ? sortBinsByPosition(filterBins(bins, deferredFilter)) : []),
    [bins, deferredFilter],
  );
  const selected = useMemo(() => new Set(selection), [selection]);
  const active = isFilterActive(filter);

  if (!layout) return null;

  const toggle = (list: readonly string[], value: string) =>
    list.some((v) => v.toLowerCase() === value.toLowerCase())
      ? list.filter((v) => v.toLowerCase() !== value.toLowerCase())
      : [...list, value];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-line px-3 pt-3 pb-2.5">
        <div className="relative">
          <Search
            size={14}
            className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-fg-3"
            aria-hidden="true"
          />
          <input
            type="search"
            value={filter.query}
            onChange={(e) => {
              setFilter({ query: e.target.value });
              setLimit(PAGE);
            }}
            onKeyDown={(e) =>
              e.key === 'Escape' && filter.query && (e.stopPropagation(), setFilter({ query: '' }))
            }
            placeholder="Search bins… e.g. M3, 2x3, 6u"
            aria-label="Search bins"
            className="h-8 w-full rounded-[5px] border border-line bg-surface-2 pr-7 pl-7 text-[12.5px] text-fg placeholder:text-fg-3 hover:border-line-strong focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent-soft focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {filter.query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setFilter({ query: '' })}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-[3px] p-0.5 text-fg-3 hover:bg-surface-3 hover:text-fg"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {categories.length > 0 && (
          <div className="mt-2.5">
            <p className="mb-1 text-[10.5px] font-semibold tracking-wide text-fg-3 uppercase">
              Categories
            </p>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by category">
              {categories.map((c) => (
                <Chip
                  key={c.value}
                  label={c.value}
                  count={c.count}
                  active={filter.categories.some((x) => x.toLowerCase() === c.value.toLowerCase())}
                  onClick={() => setFilter({ categories: toggle(filter.categories, c.value) })}
                />
              ))}
            </div>
          </div>
        )}
        {tags.length > 0 && (
          <div className="mt-2">
            <p className="mb-1 text-[10.5px] font-semibold tracking-wide text-fg-3 uppercase">
              Tags
            </p>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by tag">
              {tags.slice(0, 30).map((t) => (
                <Chip
                  key={t.value}
                  label={`#${t.value}`}
                  count={t.count}
                  active={filter.tags.some((x) => x.toLowerCase() === t.value.toLowerCase())}
                  onClick={() => setFilter({ tags: toggle(filter.tags, t.value) })}
                />
              ))}
            </div>
          </div>
        )}
        <div
          className="mt-2.5 flex items-center justify-between text-[11.5px] text-fg-3"
          aria-live="polite"
        >
          <span className="tabular">
            {active
              ? `${results.length} of ${layout.bins.length} bins`
              : `${layout.bins.length} bins`}
          </span>
          {active && (
            <button
              type="button"
              onClick={clearFilter}
              className="font-medium text-accent-text hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
        {layout.bins.length === 0 ? (
          <div className="flex flex-col items-center px-4 py-10 text-center">
            <PackageOpen size={22} className="text-fg-3" aria-hidden="true" />
            <p className="mt-2 text-[12.5px] font-medium text-fg-2">No bins yet</p>
            <p className="mt-0.5 text-[11.5px] text-fg-3">Bins you add will be listed here.</p>
          </div>
        ) : results.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-[12.5px] font-medium text-fg-2">No matching bins</p>
            <p className="mt-0.5 text-[11.5px] text-fg-3">
              Try another search term or clear the filters.
            </p>
          </div>
        ) : (
          <>
            <ul aria-label="Bins" className="space-y-px">
              {results.slice(0, limit).map((b) => (
                <BinRow key={b.id} bin={b} selected={selected.has(b.id)} onSelect={onSelect} />
              ))}
            </ul>
            {results.length > limit && (
              <button
                type="button"
                onClick={() => setLimit((l) => l + PAGE)}
                className="mt-1 w-full rounded-[5px] py-1.5 text-[12px] font-medium text-accent-text hover:bg-accent-soft"
              >
                Show {Math.min(PAGE, results.length - limit)} more
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
