import { useEffect, useId, useMemo, useRef } from 'react';
import { CopyPlus, RotateCw, Trash2 } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/Button';
import { ColorPicker } from '@/components/ui/ColorPicker';
import {
  FieldLabel,
  Input,
  NumberStepper,
  SegmentedControl,
  Switch,
  TextArea,
} from '@/components/ui/Field';
import { Section, Stat } from '@/components/ui/Section';
import { TagInput } from '@/components/ui/TagInput';
import { GRIDFINITY_SPEC, LIMITS } from '@/config/gridfinity';
import {
  binModelSize,
  binOffsetMm,
  binPhysicalSize,
  seatedBinTopMm,
} from '@/lib/gridfinity/dimensions';
import {
  describeBinExtent,
  describeBinFootprint,
  describeHeightUnits,
  formatLength,
} from '@/lib/gridfinity/measurement';
import { collectCategories, collectTags } from '@/lib/layout/search';
import { MOD_LABEL } from '@/lib/utils/platform';
import {
  deleteBins,
  duplicateSelection,
  rotateSelection,
  setGeometry,
  setHeight,
  setRotation,
  updateBins,
} from '@/state/commands';
import { useLayoutStore } from '@/state/layoutStore';
import { useMeasurementPrefs } from '@/state/prefsStore';
import { useUiStore } from '@/state/uiStore';
import { BinPrintSection } from '@/features/designer/PrintFileSections';
import type { Bin, Layout, Rotation } from '@/types/layout';

// Focus requests are one-shot: remember which one was handled so a later
// remount (e.g. selecting another bin) doesn't steal focus again.
let handledFocusNonce = 0;

const FRONT_LABEL: Record<Rotation, string> = {
  0: 'Label faces the front',
  90: 'Label faces right',
  180: 'Label faces the back',
  270: 'Label faces left',
};

export function BinInspector({ layout, bin }: { layout: Layout; bin: Bin }) {
  const prefs = useMeasurementPrefs();
  const seal = useLayoutStore((s) => s.sealHistory);
  const nameRef = useRef<HTMLInputElement>(null);
  const focusRequest = useUiStore((s) => s.focusRequest);
  const categoryListId = useId();
  const nameId = useId();
  const contentsId = useId();
  const categoryId = useId();
  const notesId = useId();

  const categories = useMemo(
    () => collectCategories(layout.bins).map((c) => c.value),
    [layout.bins],
  );
  const tagSuggestions = useMemo(() => collectTags(layout.bins).map((t) => t.value), [layout.bins]);

  useEffect(() => {
    if (focusRequest?.target === 'bin-name' && focusRequest.nonce !== handledFocusNonce) {
      handledFocusNonce = focusRequest.nonce;
      nameRef.current?.focus();
      nameRef.current?.select();
    }
  }, [focusRequest]);

  const size = binPhysicalSize(bin);
  const model = binModelSize(bin);
  const offset = binOffsetMm(bin);
  const seated = seatedBinTopMm(bin, layout.settings.baseplateStyle);
  const edit = (field: string) => `${field}:${bin.id}`;

  return (
    <div>
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.04em] text-fg-3 uppercase">Bin</p>
          <p className="truncate text-[12px] text-fg-2 tabular">
            {describeBinFootprint(bin.w, bin.d, prefs)}
          </p>
        </div>
        <div className="flex items-center gap-0.5">
          <IconButton
            label="Rotate 90°"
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
            onClick={() => deleteBins([bin.id])}
          />
        </div>
      </div>

      <Section title="Details">
        <div className="space-y-2.5">
          <div>
            <FieldLabel htmlFor={nameId}>Name</FieldLabel>
            <Input
              ref={nameRef}
              id={nameId}
              value={bin.name}
              maxLength={LIMITS.maxNameLength}
              placeholder="e.g. M3 Screws"
              onChange={(e) => updateBins([bin.id], { name: e.target.value }, edit('name'))}
              onBlur={seal}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
          </div>
          <div>
            <FieldLabel htmlFor={contentsId}>Contents</FieldLabel>
            <Input
              id={contentsId}
              value={bin.contents}
              maxLength={LIMITS.maxTextLength}
              placeholder="What goes in this bin? e.g. M3 × 8 mm"
              onChange={(e) => updateBins([bin.id], { contents: e.target.value }, edit('contents'))}
              onBlur={seal}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
          </div>
          <div>
            <FieldLabel htmlFor={categoryId}>Category</FieldLabel>
            <Input
              id={categoryId}
              list={categoryListId}
              value={bin.category}
              maxLength={LIMITS.maxNameLength}
              placeholder="e.g. Fasteners"
              onChange={(e) => updateBins([bin.id], { category: e.target.value }, edit('category'))}
              onBlur={seal}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            <datalist id={categoryListId}>
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <TagInput
            label="Tags"
            tags={bin.tags}
            suggestions={tagSuggestions}
            onChange={(tags) => updateBins([bin.id], { tags })}
          />
          <div>
            <p className="mb-1 text-[11.5px] font-medium text-fg-2">Colour</p>
            <ColorPicker value={bin.color} onChange={(color) => updateBins([bin.id], { color })} />
          </div>
          <div>
            <FieldLabel htmlFor={notesId}>Notes</FieldLabel>
            <TextArea
              id={notesId}
              value={bin.notes}
              maxLength={LIMITS.maxTextLength}
              placeholder="Anything else worth remembering"
              rows={3}
              onChange={(e) => updateBins([bin.id], { notes: e.target.value }, edit('notes'))}
              onBlur={seal}
            />
          </div>
        </div>
      </Section>

      <Section title="Size">
        <div className="grid grid-cols-2 gap-x-2 gap-y-2.5">
          <NumberStepper
            label="Width"
            value={bin.w}
            min={LIMITS.minBinUnits}
            max={Math.min(LIMITS.maxBinUnits, layout.grid.cols)}
            suffix="U"
            hint={prefs.mode === 'units' ? undefined : formatLength(size.widthMm, prefs.lengthUnit)}
            onChange={(w) => setGeometry(bin.id, { w })}
          />
          <NumberStepper
            label="Depth"
            value={bin.d}
            min={LIMITS.minBinUnits}
            max={Math.min(LIMITS.maxBinUnits, layout.grid.rows)}
            suffix="U"
            hint={prefs.mode === 'units' ? undefined : formatLength(size.depthMm, prefs.lengthUnit)}
            onChange={(d) => setGeometry(bin.id, { d })}
          />
          <NumberStepper
            label="Height"
            value={bin.h}
            min={LIMITS.minBinHeightUnits}
            max={LIMITS.maxBinHeightUnits}
            suffix="U"
            hint={
              prefs.mode === 'units' ? undefined : formatLength(size.heightMm, prefs.lengthUnit)
            }
            onChange={(h) => setHeight([bin.id], h)}
          />
          <div className="flex items-end pb-1">
            <Switch
              label="Stacking lip"
              checked={bin.stackingLip}
              onChange={(stackingLip) => updateBins([bin.id], { stackingLip })}
            />
          </div>
        </div>
        <dl className="mt-3 rounded-[6px] border border-line bg-surface-2 px-2.5 py-1.5">
          <Stat label="Outer width" value={describeBinExtent(bin.w, prefs)} />
          <Stat label="Outer depth" value={describeBinExtent(bin.d, prefs)} />
          <Stat label="Height" value={describeHeightUnits(bin.h, prefs)} sub="excl. lip" />
          {bin.stackingLip && (
            <Stat
              label="With stacking lip"
              value={formatLength(size.totalHeightMm, prefs.lengthUnit)}
              sub={`+${formatLength(GRIDFINITY_SPEC.stackingLip.heightMm, prefs.lengthUnit)}`}
            />
          )}
          <Stat label="Top above drawer floor" value={formatLength(seated, prefs.lengthUnit)} />
        </dl>
      </Section>

      <Section title="Placement">
        <div className="grid grid-cols-2 gap-2">
          <NumberStepper
            label="Column (X)"
            value={bin.x}
            min={0}
            max={Math.max(0, layout.grid.cols - bin.w)}
            hint={prefs.mode === 'units' ? undefined : formatLength(offset.xMm, prefs.lengthUnit)}
            onChange={(x) => setGeometry(bin.id, { x })}
          />
          <NumberStepper
            label="Row (Y)"
            value={bin.y}
            min={0}
            max={Math.max(0, layout.grid.rows - bin.d)}
            hint={prefs.mode === 'units' ? undefined : formatLength(offset.yMm, prefs.lengthUnit)}
            onChange={(y) => setGeometry(bin.id, { y })}
          />
        </div>
        <div className="mt-2.5">
          <p className="mb-1 text-[11.5px] font-medium text-fg-2">Rotation</p>
          <SegmentedControl
            label="Rotation"
            value={String(bin.rotation) as `${Rotation}`}
            options={[
              { value: '0', label: '0°' },
              { value: '90', label: '90°' },
              { value: '180', label: '180°' },
              { value: '270', label: '270°' },
            ]}
            onChange={(v) => setRotation(bin.id, Number(v))}
            className="w-full"
            size="xs"
          />
          <p className="mt-1.5 text-[11.5px] leading-snug text-fg-3">
            {FRONT_LABEL[bin.rotation]}
            {(bin.rotation === 90 || bin.rotation === 270) &&
              ` · model is ${model.w} × ${model.d}, turned to fit ${bin.w} × ${bin.d}`}
          </p>
        </div>
        <p className="mt-2 text-[11px] leading-snug text-fg-3">
          Position is the bin's top-left cell. Physical offsets are measured from the baseplate's
          back-left corner to the bin wall.
        </p>
      </Section>

      <BinPrintSection bin={bin} />

      <div className="flex gap-2 px-3 py-3">
        <Button icon={<CopyPlus size={14} />} className="flex-1" onClick={duplicateSelection}>
          Duplicate
        </Button>
        <Button
          variant="danger-ghost"
          icon={<Trash2 size={14} />}
          className="flex-1"
          onClick={() => deleteBins([bin.id])}
        >
          Delete
        </Button>
      </div>
    </div>
  );
}
