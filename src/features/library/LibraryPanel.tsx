import { useState } from 'react';
import { BookmarkPlus, Clock, GripVertical, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { NumberStepper } from '@/components/ui/Field';
import { Section } from '@/components/ui/Section';
import { Tooltip } from '@/components/ui/Tooltip';
import {
  COMMON_HEIGHT_UNITS,
  COMMON_SIZE_PRESETS,
  LIMITS,
  type SizePreset,
} from '@/config/gridfinity';
import { binOuterMm } from '@/lib/gridfinity/dimensions';
import {
  describeBinFootprint,
  describeBinHeight,
  formatLengthValue,
} from '@/lib/gridfinity/measurement';
import { cn } from '@/lib/utils/cn';
import { Footprint } from '@/features/library/Footprint';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { consumeSuppressedClick, startLibraryDrag } from '@/features/library/libraryDrag';
import { SavedBinsSection } from '@/features/library/SavedBinsSection';
import { addBin } from '@/state/commands';
import { useMeasurementPrefs, usePrefsStore } from '@/state/prefsStore';

function SizeButton({
  size,
  onRemove,
  compact,
  onAdd,
}: {
  size: SizePreset;
  onRemove?: () => void;
  compact?: boolean;
  onAdd?: () => void;
}) {
  const prefs = useMeasurementPrefs();
  const physical = `${formatLengthValue(binOuterMm(size.w), prefs.lengthUnit)} × ${formatLengthValue(binOuterMm(size.d), prefs.lengthUnit)}`;
  return (
    <div className="group relative">
      <Tooltip
        content={`Add a ${describeBinFootprint(size.w, size.d, { ...prefs, mode: 'both' })} bin — click, or drag onto the grid`}
        side="right"
        className="w-full"
      >
        <button
          type="button"
          onPointerDown={(e) => startLibraryDrag(e, size)}
          onClick={() => {
            if (consumeSuppressedClick()) return;
            if (addBin(size)) onAdd?.();
          }}
          aria-label={`Add ${size.w} by ${size.d} bin`}
          className={cn(
            'flex w-full cursor-grab flex-col items-center justify-center gap-1 rounded-[6px] border border-line bg-surface px-1 text-fg-2 transition-[border-color,background-color,box-shadow] duration-100 hover:border-accent hover:bg-accent-soft hover:text-accent-text active:cursor-grabbing',
            compact ? 'h-[52px]' : 'h-[64px]',
          )}
        >
          <Footprint w={size.w} d={size.d} />
          <span className="text-[12px] leading-none font-semibold text-fg tabular">
            {size.w}×{size.d}
          </span>
          {!compact && prefs.mode !== 'units' && (
            <span className="text-[9.5px] leading-none text-fg-3 tabular">{physical}</span>
          )}
        </button>
      </Tooltip>
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove saved size ${size.w} by ${size.d}`}
          onClick={onRemove}
          className="absolute -top-1.5 -right-1.5 hidden h-4 w-4 items-center justify-center rounded-full border border-line bg-surface text-fg-3 shadow-sm group-focus-within:flex group-hover:flex hover:text-danger"
        >
          <X size={10} />
        </button>
      )}
    </div>
  );
}

/** @param onAdd called after a bin is added (used to close mobile sheets). */
export function LibraryPanel({ onAdd }: { onAdd?: () => void } = {}) {
  const prefs = useMeasurementPrefs();
  const height = usePrefsStore((s) => s.newBinHeight);
  const recent = usePrefsStore((s) => s.recentSizes);
  const custom = usePrefsStore((s) => s.customPresets);
  const setPrefs = usePrefsStore((s) => s.setPrefs);
  const addCustomPreset = usePrefsStore((s) => s.addCustomPreset);
  const removeCustomPreset = usePrefsStore((s) => s.removeCustomPreset);
  const coarsePointer = useMediaQuery('(pointer: coarse)');
  const [customW, setCustomW] = useState(2);
  const [customD, setCustomD] = useState(3);

  const isBuiltIn = (s: SizePreset) => COMMON_SIZE_PRESETS.some((p) => p.w === s.w && p.d === s.d);
  const isSaved =
    custom.some((p) => p.w === customW && p.d === customD) || isBuiltIn({ w: customW, d: customD });

  return (
    <div>
      <Section title="New bin height">
        <div className="flex items-end gap-2">
          <NumberStepper
            label="Height"
            hideLabel
            value={height}
            min={LIMITS.minBinHeightUnits}
            max={LIMITS.maxBinHeightUnits}
            suffix="U"
            onChange={(v) => setPrefs({ newBinHeight: v })}
            className="w-[108px]"
          />
          <span className="pb-1.5 text-[11.5px] text-fg-3 tabular">
            {describeBinHeight(height, true, { ...prefs, mode: 'mm' })} with lip
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Common heights">
          {COMMON_HEIGHT_UNITS.map((h) => (
            <button
              key={h}
              type="button"
              aria-pressed={h === height}
              onClick={() => setPrefs({ newBinHeight: h })}
              className={cn(
                'h-6 min-w-[32px] rounded-[4px] border px-1.5 text-[11.5px] font-medium tabular transition-colors',
                h === height
                  ? 'border-accent bg-accent-soft text-accent-text'
                  : 'border-line text-fg-3 hover:border-line-strong hover:text-fg',
              )}
            >
              {h}U
            </button>
          ))}
        </div>
      </Section>

      <SavedBinsSection onAdd={onAdd} />

      {recent.length > 0 && (
        <Section
          title={
            <span className="flex items-center gap-1">
              <Clock size={11} aria-hidden="true" /> Recently used
            </span>
          }
        >
          <div className="grid grid-cols-3 gap-1.5">
            {recent.map((s) => (
              <SizeButton key={`${s.w}x${s.d}`} size={s} compact onAdd={onAdd} />
            ))}
          </div>
        </Section>
      )}

      <Section title="Common sizes">
        <p className="-mt-1 mb-2.5 flex items-center gap-1 text-[11.5px] leading-snug text-fg-3">
          <GripVertical size={12} className="shrink-0" aria-hidden="true" />
          {coarsePointer ? 'Tap a size to add it.' : 'Click to add, or drag onto the grid.'}
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          {COMMON_SIZE_PRESETS.map((s) => (
            <SizeButton key={`${s.w}x${s.d}`} size={s} onAdd={onAdd} />
          ))}
          {custom.map((s) => (
            <SizeButton
              key={`c${s.w}x${s.d}`}
              size={s}
              onAdd={onAdd}
              onRemove={() => removeCustomPreset(s)}
            />
          ))}
        </div>
      </Section>

      <Section title="Custom size">
        <div className="flex items-end gap-1.5">
          <NumberStepper
            label="Width"
            value={customW}
            min={LIMITS.minBinUnits}
            max={LIMITS.maxBinUnits}
            suffix="U"
            onChange={setCustomW}
            className="flex-1"
          />
          <span className="pb-1.5 text-fg-3" aria-hidden="true">
            ×
          </span>
          <NumberStepper
            label="Depth"
            value={customD}
            min={LIMITS.minBinUnits}
            max={LIMITS.maxBinUnits}
            suffix="U"
            onChange={setCustomD}
            className="flex-1"
          />
        </div>
        <p className="mt-1.5 text-[11.5px] text-fg-3 tabular">
          {describeBinFootprint(customW, customD, { ...prefs, mode: 'mm' })} ·{' '}
          {describeBinHeight(height, true, { ...prefs, mode: 'units' })}
        </p>
        <div className="mt-2 flex gap-1.5">
          <Button
            variant="primary"
            icon={<Plus size={14} />}
            className="flex-1"
            onClick={() => addBin({ w: customW, d: customD }) && onAdd?.()}
          >
            Add {customW}×{customD} bin
          </Button>
          <Button
            icon={<BookmarkPlus size={14} />}
            disabled={isSaved}
            title={isSaved ? 'Already in the size list' : 'Save this size to the list'}
            onClick={() => addCustomPreset({ w: customW, d: customD })}
          >
            Save
          </Button>
        </div>
      </Section>
    </div>
  );
}
