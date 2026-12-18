import { Eraser, Scissors, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { NumberStepper, SegmentedControl, Select, Switch } from '@/components/ui/Field';
import { Section, Stat } from '@/components/ui/Section';
import { BASEPLATE_STYLES, type BaseplateStyleId, LIMITS } from '@/config/gridfinity';
import { baseplateHeightMm, gridSpanMm, maxHeightUnitsForMm } from '@/lib/gridfinity/dimensions';
import {
  convertLength,
  describeGridExtent,
  describeGridFootprint,
  formatLength,
  type LengthUnit,
  toMm,
} from '@/lib/gridfinity/measurement';
import { minimumGridFor } from '@/lib/layout/operations';
import { useLayoutStats } from '@/hooks/useLayoutStats';
import { LayoutPrintSection } from '@/features/designer/PrintFileSections';
import { MEASUREMENT_MODE_OPTIONS } from '@/features/layout-panel/options';
import { changeSettings, clearLayout, fitView, resizeGrid, trimGrid } from '@/state/commands';
import { useActiveLayout } from '@/state/layoutStore';
import { useMeasurementPrefs, usePrefsStore } from '@/state/prefsStore';

export function LayoutPanel() {
  const layout = useActiveLayout();
  const stats = useLayoutStats();
  const prefs = useMeasurementPrefs();
  const setPrefs = usePrefsStore((s) => s.setPrefs);
  const showGrid = usePrefsStore((s) => s.showGrid);
  const showRulers = usePrefsStore((s) => s.showRulers);
  const showDimensions = usePrefsStore((s) => s.showDimensions);
  if (!layout || !stats) return null;

  const min = minimumGridFor(layout);
  const drawer = layout.settings.drawer;
  const unit = prefs.lengthUnit;
  const stepFor = (u: LengthUnit) => (u === 'in' ? 0.25 : 1);
  const toDisplay = (mm: number) => Math.round(convertLength(mm, unit) * 100) / 100;

  const setDrawer = (patch: Partial<NonNullable<typeof drawer>>) => {
    const base = drawer ?? {
      widthMm: gridSpanMm(layout.grid.cols),
      depthMm: gridSpanMm(layout.grid.rows),
      heightMm: 0,
    };
    changeSettings({ drawer: { ...base, ...patch } });
  };

  const resize = (cols: number, rows: number) => {
    if (resizeGrid({ cols, rows })) requestAnimationFrame(fitView);
    return true;
  };

  return (
    <div>
      <Section title="Organizer footprint">
        <div className="flex items-end gap-1.5">
          <NumberStepper
            label="Width"
            value={layout.grid.cols}
            min={Math.max(LIMITS.minLayoutUnits, min.cols)}
            max={LIMITS.maxLayoutUnits}
            suffix="U"
            onChange={(v) => resize(v, layout.grid.rows)}
            className="flex-1"
          />
          <span className="pb-1.5 text-fg-3" aria-hidden="true">
            ×
          </span>
          <NumberStepper
            label="Depth"
            value={layout.grid.rows}
            min={Math.max(LIMITS.minLayoutUnits, min.rows)}
            max={LIMITS.maxLayoutUnits}
            suffix="U"
            onChange={(v) => resize(layout.grid.cols, v)}
            className="flex-1"
          />
        </div>
        <dl className="mt-2.5">
          <Stat label="Width" value={describeGridExtent(layout.grid.cols, prefs)} />
          <Stat label="Depth" value={describeGridExtent(layout.grid.rows, prefs)} />
          <Stat label="Cells" value={stats.totalCells} />
        </dl>
        {layout.bins.length > 0 && (min.cols < layout.grid.cols || min.rows < layout.grid.rows) && (
          <Button
            size="xs"
            variant="ghost"
            icon={<Scissors size={12} />}
            className="mt-1.5 -ml-1.5"
            onClick={trimGrid}
          >
            Shrink to fit bins ({min.cols} × {min.rows})
          </Button>
        )}
        {layout.bins.length > 0 &&
          min.cols === layout.grid.cols &&
          min.rows === layout.grid.rows && (
            <p className="mt-1.5 text-[11px] leading-snug text-fg-3">
              Bins reach {min.cols} × {min.rows}; move them to shrink further.
            </p>
          )}
      </Section>

      <Section title="Drawer fit" collapsible defaultOpen={drawer !== null}>
        <Switch
          label="Match a drawer"
          description="Enter the drawer's inside dimensions to see how the grid fits."
          checked={drawer !== null}
          onChange={(on) => (on ? setDrawer({}) : changeSettings({ drawer: null }))}
        />
        {drawer && (
          <div className="mt-3 space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              <NumberStepper
                label={`Width (${unit})`}
                value={toDisplay(drawer.widthMm)}
                min={1}
                max={toDisplay(10_000)}
                step={stepFor(unit)}
                allowDecimal
                onChange={(v) => setDrawer({ widthMm: toMm(v, unit) })}
              />
              <NumberStepper
                label={`Depth (${unit})`}
                value={toDisplay(drawer.depthMm)}
                min={1}
                max={toDisplay(10_000)}
                step={stepFor(unit)}
                allowDecimal
                onChange={(v) => setDrawer({ depthMm: toMm(v, unit) })}
              />
            </div>
            <NumberStepper
              label={`Inside height (${unit}, optional)`}
              value={toDisplay(drawer.heightMm)}
              min={0}
              max={toDisplay(2_000)}
              step={stepFor(unit)}
              allowDecimal
              onChange={(v) => setDrawer({ heightMm: toMm(v, unit) })}
            />
            {stats.drawer && (
              <div className="rounded-[6px] border border-line bg-surface-2 px-2.5 py-2">
                <dl>
                  <Stat
                    label="Max grid"
                    value={`${stats.drawer.maxCols} × ${stats.drawer.maxRows}`}
                  />
                  <Stat
                    label="Spare width"
                    value={formatLength(stats.drawer.spareWidthMm, unit)}
                    tone={stats.drawer.spareWidthMm < 0 ? 'danger' : undefined}
                  />
                  <Stat
                    label="Spare depth"
                    value={formatLength(stats.drawer.spareDepthMm, unit)}
                    tone={stats.drawer.spareDepthMm < 0 ? 'danger' : undefined}
                  />
                  {stats.drawer.spareHeightMm !== null && (
                    <>
                      <Stat
                        label="Headroom"
                        value={formatLength(stats.drawer.spareHeightMm, unit)}
                        tone={stats.drawer.spareHeightMm < 0 ? 'danger' : undefined}
                      />
                      <Stat
                        label="Tallest bin that fits"
                        value={`${maxHeightUnitsForMm(drawer.heightMm, layout.settings.baseplateStyle, true)}U`}
                        sub="with lip"
                      />
                    </>
                  )}
                </dl>
                <p
                  className={`mt-1.5 text-[11.5px] font-medium ${stats.drawer.fits ? 'text-success' : 'text-danger'}`}
                >
                  {stats.drawer.fits
                    ? 'The organizer fits this drawer.'
                    : 'The organizer does not fit this drawer.'}
                </p>
                {(stats.drawer.maxCols !== layout.grid.cols ||
                  stats.drawer.maxRows !== layout.grid.rows) &&
                  stats.drawer.maxCols >= min.cols &&
                  stats.drawer.maxRows >= min.rows &&
                  stats.drawer.maxCols > 0 &&
                  stats.drawer.maxRows > 0 && (
                    <Button
                      size="xs"
                      icon={<Wand2 size={12} />}
                      className="mt-2"
                      onClick={() => resize(stats.drawer!.maxCols, stats.drawer!.maxRows)}
                    >
                      Use largest grid ({stats.drawer.maxCols} × {stats.drawer.maxRows})
                    </Button>
                  )}
              </div>
            )}
          </div>
        )}
      </Section>

      <Section title="Baseplate">
        <label htmlFor="baseplate-style" className="sr-only">
          Baseplate style
        </label>
        <Select
          id="baseplate-style"
          value={layout.settings.baseplateStyle}
          onChange={(e) => changeSettings({ baseplateStyle: e.target.value as BaseplateStyleId })}
        >
          {BASEPLATE_STYLES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </Select>
        <p className="mt-1.5 text-[11.5px] leading-snug text-fg-3">
          {BASEPLATE_STYLES.find((s) => s.id === layout.settings.baseplateStyle)?.description}
        </p>
        <dl className="mt-2">
          <Stat
            label="Baseplate size"
            value={describeGridFootprint(layout.grid.cols, layout.grid.rows, {
              ...prefs,
              mode: 'mm',
            })}
          />
          <Stat
            label="Baseplate height"
            value={formatLength(baseplateHeightMm(layout.settings.baseplateStyle), unit)}
          />
        </dl>
      </Section>

      <Section title="Editing">
        <div className="space-y-3">
          <Switch
            label="Snap while dragging"
            description="Bins jump cell by cell. Off: bins glide with the pointer and land on the highlighted cells."
            checked={layout.settings.snapToGrid}
            onChange={(v) => changeSettings({ snapToGrid: v })}
          />
          <Switch
            label="Allow overlap"
            description="Let bins share cells (e.g. for stacked bins). Overlaps are highlighted."
            checked={layout.settings.allowOverlap}
            onChange={(v) => changeSettings({ allowOverlap: v })}
          />
        </div>
      </Section>

      <Section title="Display">
        <div className="space-y-3">
          <div>
            <p className="mb-1 text-[11.5px] font-medium text-fg-2">Measurements</p>
            <SegmentedControl
              label="Measurement display"
              value={prefs.mode}
              options={MEASUREMENT_MODE_OPTIONS}
              onChange={(v) => setPrefs({ measurementMode: v })}
              className="w-full"
              size="xs"
            />
          </div>
          <div>
            <p className="mb-1 text-[11.5px] font-medium text-fg-2">Physical unit</p>
            <SegmentedControl
              label="Physical unit"
              value={prefs.lengthUnit}
              options={[
                { value: 'mm', label: 'Millimetres' },
                { value: 'in', label: 'Inches' },
              ]}
              onChange={(v) => setPrefs({ lengthUnit: v })}
              className="w-full"
              size="xs"
            />
          </div>
          <Switch
            label="Show grid sockets"
            checked={showGrid}
            onChange={(v) => setPrefs({ showGrid: v })}
          />
          <Switch
            label="Show rulers"
            checked={showRulers}
            onChange={(v) => setPrefs({ showRulers: v })}
          />
          <Switch
            label="Dimension guides"
            description="Annotate the selection with its size."
            checked={showDimensions}
            onChange={(v) => setPrefs({ showDimensions: v })}
          />
        </div>
      </Section>

      <LayoutPrintSection layout={layout} />

      <Section title="Reset">
        <Button
          variant="danger-ghost"
          icon={<Eraser size={14} />}
          disabled={layout.bins.length === 0}
          onClick={clearLayout}
          className="-ml-2"
        >
          Clear all bins…
        </Button>
      </Section>
    </div>
  );
}
