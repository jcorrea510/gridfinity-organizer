import { useId, useMemo, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  CopyPlus,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/Button';
import { ColorPicker } from '@/components/ui/ColorPicker';
import { FieldLabel, Input, NumberStepper } from '@/components/ui/Field';
import { Section, Stat } from '@/components/ui/Section';
import { LIMITS } from '@/config/gridfinity';
import {
  describeBinExtent,
  describeBinFootprint,
  describeHeightUnits,
} from '@/lib/gridfinity/measurement';
import { collectCategories } from '@/lib/layout/search';
import { summarizeSelection } from '@/lib/layout/stats';
import { MOD_LABEL } from '@/lib/utils/platform';
import {
  alignSelection,
  deleteSelection,
  distributeSelection,
  duplicateSelection,
  rotateSelection,
  setHeight,
  updateBins,
} from '@/state/commands';
import { useMeasurementPrefs } from '@/state/prefsStore';
import type { Layout } from '@/types/layout';

export function MultiInspector({ layout, ids }: { layout: Layout; ids: string[] }) {
  const prefs = useMeasurementPrefs();
  const idSet = useMemo(() => new Set(ids), [ids]);
  const bins = useMemo(() => layout.bins.filter((b) => idSet.has(b.id)), [layout.bins, idSet]);
  const summary = useMemo(() => summarizeSelection(layout, idSet), [layout, idSet]);
  const categories = useMemo(
    () => collectCategories(layout.bins).map((c) => c.value),
    [layout.bins],
  );
  const sharedCategory = bins.every((b) => b.category === bins[0]?.category)
    ? (bins[0]?.category ?? '')
    : '';
  const [category, setCategory] = useState<string | null>(null);
  const sharedColor = bins.every((b) => b.color === bins[0]?.color)
    ? (bins[0]?.color ?? null)
    : null;
  const heights = new Set(bins.map((b) => b.h));
  const sharedHeight = heights.size === 1 ? bins[0]!.h : null;
  const categoryId = useId();
  const listId = useId();
  const b = summary.bounds!;

  const commitCategory = () => {
    if (category === null) return;
    updateBins(ids, { category });
    setCategory(null);
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.04em] text-fg-3 uppercase">
            Selection
          </p>
          <p className="text-[12.5px] font-medium text-fg">{summary.count} bins</p>
        </div>
        <div className="flex items-center gap-0.5">
          <IconButton
            label="Rotate each 90°"
            shortcut="R"
            icon={<RotateCw size={15} />}
            onClick={rotateSelection}
          />
          <IconButton
            label="Duplicate"
            shortcut={`${MOD_LABEL} D`}
            icon={<CopyPlus size={15} />}
            onClick={duplicateSelection}
          />
          <IconButton
            label="Delete"
            shortcut="Del"
            variant="danger-ghost"
            icon={<Trash2 size={15} />}
            onClick={deleteSelection}
          />
        </div>
      </div>

      <Section title="Combined dimensions">
        <dl>
          <Stat label="Span" value={describeBinFootprint(b.w, b.d, { ...prefs, mode: 'units' })} />
          <Stat label="Overall width" value={describeBinExtent(b.w, prefs)} />
          <Stat label="Overall depth" value={describeBinExtent(b.d, prefs)} />
          <Stat label="Cells covered" value={summary.cells} sub={`of ${b.w * b.d} in span`} />
          <Stat label="Tallest" value={describeHeightUnits(summary.maxHeightUnits, prefs)} />
          <Stat label="Top-left cell" value={`${b.x}, ${b.y}`} />
        </dl>
      </Section>

      <Section title="Arrange">
        <div role="toolbar" aria-label="Align and distribute" className="flex flex-wrap gap-0.5">
          <IconButton
            label="Align left"
            icon={<AlignStartVertical size={15} />}
            onClick={() => alignSelection('left')}
          />
          <IconButton
            label="Align horizontal centres"
            icon={<AlignCenterVertical size={15} />}
            onClick={() => alignSelection('center-x')}
          />
          <IconButton
            label="Align right"
            icon={<AlignEndVertical size={15} />}
            onClick={() => alignSelection('right')}
          />
          <div className="mx-1 w-px self-stretch bg-line" />
          <IconButton
            label="Align top"
            icon={<AlignStartHorizontal size={15} />}
            onClick={() => alignSelection('top')}
          />
          <IconButton
            label="Align vertical centres"
            icon={<AlignCenterHorizontal size={15} />}
            onClick={() => alignSelection('center-y')}
          />
          <IconButton
            label="Align bottom"
            icon={<AlignEndHorizontal size={15} />}
            onClick={() => alignSelection('bottom')}
          />
          <div className="mx-1 w-px self-stretch bg-line" />
          <IconButton
            label="Distribute horizontally"
            icon={<AlignHorizontalSpaceAround size={15} />}
            disabled={summary.count < 3}
            onClick={() => distributeSelection('horizontal')}
          />
          <IconButton
            label="Distribute vertically"
            icon={<AlignVerticalSpaceAround size={15} />}
            disabled={summary.count < 3}
            onClick={() => distributeSelection('vertical')}
          />
        </div>
        {summary.count < 3 && (
          <p className="mt-1.5 text-[11px] text-fg-3">Select three or more bins to distribute.</p>
        )}
      </Section>

      <Section title="Edit all">
        <div className="space-y-2.5">
          <NumberStepper
            label="Height"
            value={sharedHeight ?? summary.maxHeightUnits}
            min={LIMITS.minBinHeightUnits}
            max={LIMITS.maxBinHeightUnits}
            suffix="U"
            hint={sharedHeight === null ? 'mixed' : undefined}
            onChange={(h) => setHeight(ids, h)}
          />
          <div>
            <FieldLabel
              htmlFor={categoryId}
              hint={sharedCategory === '' && bins.some((x) => x.category) ? 'mixed' : undefined}
            >
              Category
            </FieldLabel>
            <Input
              id={categoryId}
              list={listId}
              value={category ?? sharedCategory}
              placeholder="Set category for all"
              onChange={(e) => setCategory(e.target.value)}
              onBlur={commitCategory}
              onKeyDown={(e) => e.key === 'Enter' && commitCategory()}
            />
            <datalist id={listId}>
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div>
            <p className="mb-1 text-[11.5px] font-medium text-fg-2">Colour</p>
            <ColorPicker value={sharedColor} onChange={(color) => updateBins(ids, { color })} />
          </div>
          <div className="flex gap-1.5">
            <Button
              size="xs"
              className="flex-1"
              onClick={() => updateBins(ids, { stackingLip: true })}
            >
              Add stacking lips
            </Button>
            <Button
              size="xs"
              className="flex-1"
              onClick={() => updateBins(ids, { stackingLip: false })}
            >
              Remove lips
            </Button>
          </div>
        </div>
      </Section>
    </div>
  );
}
