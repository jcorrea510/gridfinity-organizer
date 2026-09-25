import { BIN_PALETTE, binColorVar } from '@/config/palette';
import { cn } from '@/lib/utils/cn';
import type { BinColorId } from '@/types/layout';

export function ColorPicker({
  value,
  onChange,
  label = 'Colour',
}: {
  value: BinColorId | null;
  onChange: (id: BinColorId) => void;
  label?: string;
}) {
  const index = BIN_PALETTE.findIndex((p) => p.id === value);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex flex-wrap gap-1.5"
      onKeyDown={(e) => {
        if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        const dir = e.key === 'ArrowLeft' ? -1 : 1;
        const next =
          BIN_PALETTE[(Math.max(0, index) + dir + BIN_PALETTE.length) % BIN_PALETTE.length]!;
        onChange(next.id);
        requestAnimationFrame(() =>
          e.currentTarget.querySelector<HTMLElement>(`[data-color="${next.id}"]`)?.focus(),
        );
      }}
    >
      {BIN_PALETTE.map((p, i) => {
        const selected = p.id === value;
        return (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={p.label}
            title={p.label}
            data-color={p.id}
            tabIndex={selected || (index === -1 && i === 0) ? 0 : -1}
            onClick={() => onChange(p.id)}
            className={cn(
              'relative h-[22px] w-[22px] rounded-[5px] border transition-transform duration-100 hover:scale-110',
              selected
                ? 'border-transparent ring-2 ring-accent ring-offset-1 ring-offset-surface'
                : 'border-black/10 dark:border-white/10',
            )}
            style={{ background: p.id === 'neutral' ? 'var(--surface-3)' : binColorVar(p.id) }}
          >
            {p.id === 'neutral' && (
              <span className="absolute inset-[5px] rounded-[2px] border border-dashed border-fg-3/60" />
            )}
          </button>
        );
      })}
    </div>
  );
}
