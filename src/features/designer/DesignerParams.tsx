/**
 * Parameter controls for the bin designer.
 */
import { Check, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { NumberStepper, SegmentedControl, Switch } from '@/components/ui/Field';
import { Section } from '@/components/ui/Section';
import { GRIDFINITY_SPEC } from '@/config/gridfinity';
import { binHeightMm, binOuterMm } from '@/lib/gridfinity/dimensions';
import {
  DEFAULT_BIN_PARAMS,
  DESIGN_LIMITS as L,
  sameBinParams,
  sanitizeBinParams,
  type BinParams,
  type HolePlacement,
  type LabelTabStyle,
  type MeshQuality,
} from '@/lib/bin-generator/params';
import { DESIGN_PRESETS } from '@/lib/bin-generator/presets';
import { cn } from '@/lib/utils/cn';
import { newDraftGuarded } from '@/features/designer/draftCommands';
import { GroupLabel, Hint } from '@/features/designer/fields';
import { useDesignStore } from '@/state/designStore';
import { toast } from '@/state/toastStore';

const mm = (v: number) => `${Math.round(v * 10) / 10} mm`;
const range = (min: number, max: number) => `${min}–${max} mm`;

const LABEL_OPTIONS: { value: LabelTabStyle; label: string; title: string; ariaLabel: string }[] = [
  { value: 'none', label: 'None', title: 'No label shelf', ariaLabel: 'None' },
  { value: 'full', label: 'Full', title: 'Across the whole back', ariaLabel: 'Full width' },
  { value: 'left', label: 'Left', title: 'At the back left', ariaLabel: 'Left' },
  { value: 'center', label: 'Mid', title: 'At the back centre', ariaLabel: 'Middle' },
  { value: 'right', label: 'Right', title: 'At the back right', ariaLabel: 'Right' },
];

const QUALITY_OPTIONS: { value: MeshQuality; label: string; title: string }[] = [
  { value: 'draft', label: 'Draft', title: 'Fewer triangles, fastest to build' },
  { value: 'normal', label: 'Normal', title: 'Smooth enough for printing' },
  { value: 'fine', label: 'Fine', title: 'Smoothest curves, larger files' },
];

const PLACEMENT_OPTIONS: { value: HolePlacement; label: string; title: string }[] = [
  { value: 'all', label: 'Every cell', title: 'Four holes under every grid cell' },
  { value: 'corners', label: 'Outer corners', title: 'Only the four outer corners of the bin' },
];

const PRESETS = DESIGN_PRESETS.map((p) => ({
  ...p,
  full: sanitizeBinParams({ ...DEFAULT_BIN_PARAMS, ...p.params }),
}));

function Grid2({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-2 gap-y-2.5">{children}</div>;
}

export function PresetChips({ onPick }: { onPick?: () => void }) {
  const params = useDesignStore((s) => s.draft.params);
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Presets">
      {PRESETS.map((p) => {
        const active = sameBinParams(params, p.full);
        return (
          <li key={p.label}>
            <button
              type="button"
              title={p.hint}
              aria-pressed={active}
              onClick={() => {
                // Asks first when the current bin has unsaved work.
                newDraftGuarded(p.params);
                onPick?.();
              }}
              className={cn(
                'inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[12px] font-medium transition-colors pointer-coarse:h-9',
                active
                  ? 'border-accent bg-accent-soft text-accent-text'
                  : 'border-line bg-surface-2 text-fg-2 hover:border-line-strong hover:bg-surface-3 hover:text-fg',
              )}
            >
              {active && <Check size={12} aria-hidden="true" />}
              {p.label}
              <span className="sr-only">: {p.hint}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function DesignerParams({ className }: { className?: string }) {
  const p = useDesignStore((s) => s.draft.params);
  const set = useDesignStore((s) => s.setDraftParams);
  const open = !p.solid;
  const compartments = p.compartmentsX * p.compartmentsY;
  const holes = p.magnetHoles || p.screwHoles;
  const lip = p.stackingLip && !p.solid;
  const bodyMm = binHeightMm(p.heightUnits, false);
  const totalMm = binHeightMm(p.heightUnits, lip);

  const resetDetails = () => {
    const before: BinParams = { ...p };
    const next = {
      ...DEFAULT_BIN_PARAMS,
      gridX: p.gridX,
      gridY: p.gridY,
      heightUnits: p.heightUnits,
    };
    if (sameBinParams(sanitizeBinParams(next), before)) {
      toast.info('Already using the standard settings');
      return;
    }
    set(next);
    toast.info('Reset to the standard settings', 'Size and height were kept.', {
      label: 'Undo',
      onClick: () => useDesignStore.getState().setDraftParams(before),
    });
  };

  return (
    <div className={className}>
      <Section title="Start from">
        <PresetChips />
      </Section>

      <Section title="Size">
        <div className="space-y-2.5">
          <Grid2>
            <NumberStepper
              label="Width"
              value={p.gridX}
              min={L.minGrid}
              max={L.maxGrid}
              suffix="u"
              hint={mm(binOuterMm(p.gridX))}
              onChange={(v) => set({ gridX: v })}
            />
            <NumberStepper
              label="Depth"
              value={p.gridY}
              min={L.minGrid}
              max={L.maxGrid}
              suffix="u"
              hint={mm(binOuterMm(p.gridY))}
              onChange={(v) => set({ gridY: v })}
            />
          </Grid2>
          <NumberStepper
            label="Height"
            value={p.heightUnits}
            min={p.solid ? L.minSolidHeightUnits : L.minHeightUnits}
            max={L.maxHeightUnits}
            suffix="U"
            hint={
              lip
                ? `${mm(bodyMm)} + ${GRIDFINITY_SPEC.stackingLip.heightMm} mm lip = ${mm(totalMm)}`
                : mm(totalMm)
            }
            onChange={(v) => set({ heightUnits: v })}
          />
          <Hint>
            Width and depth are in {GRIDFINITY_SPEC.gridPitchMm} mm grid units (u). Height is in{' '}
            {GRIDFINITY_SPEC.heightUnitMm} mm units (U), base included.
          </Hint>
          <Switch
            checked={lip}
            disabled={p.solid}
            onChange={(v) => set({ stackingLip: v })}
            label="Stacking lip"
            description={
              p.solid
                ? 'Solid blocks have no lip.'
                : 'Lets another bin sit on top. Turn off to fit under a lid or in a shallow drawer.'
            }
          />
          <Switch
            checked={p.solid}
            onChange={(v) => set({ solid: v })}
            label="Solid block"
            description="A filled spacer with no pocket, to fill gaps in a drawer."
          />
        </div>
      </Section>

      {open && (
        <Section title="Compartments">
          <div className="space-y-2.5">
            <Grid2>
              <NumberStepper
                label="Across"
                value={p.compartmentsX}
                min={1}
                max={L.maxCompartments}
                hint={`max ${L.maxCompartments}`}
                onChange={(v) => set({ compartmentsX: v })}
              />
              <NumberStepper
                label="Front to back"
                value={p.compartmentsY}
                min={1}
                max={L.maxCompartments}
                hint={`max ${L.maxCompartments}`}
                onChange={(v) => set({ compartmentsY: v })}
              />
            </Grid2>
            {compartments > 1 && (
              <>
                <Grid2>
                  <NumberStepper
                    label="Divider wall"
                    value={p.dividerMm}
                    min={L.minDividerMm}
                    max={L.maxDividerMm}
                    step={0.2}
                    allowDecimal
                    suffix="mm"
                    hint={range(L.minDividerMm, L.maxDividerMm)}
                    onChange={(v) => set({ dividerMm: v })}
                  />
                  <NumberStepper
                    label="Divider drop"
                    value={p.dividerDropMm}
                    min={0}
                    max={L.maxDividerDropMm}
                    step={1}
                    allowDecimal
                    suffix="mm"
                    hint={range(0, L.maxDividerDropMm)}
                    onChange={(v) => set({ dividerDropMm: v })}
                  />
                </Grid2>
                <Hint>Drop lowers the dividers below the rim so fingers reach in more easily.</Hint>
              </>
            )}
          </div>
        </Section>
      )}

      {open && (
        <Section title="Scoop and label">
          <div className="space-y-2.5">
            <NumberStepper
              label="Finger scoop"
              value={Math.round(p.scoop * 100)}
              min={0}
              max={100}
              step={10}
              suffix="%"
              hint={p.scoop === 0 ? 'off' : 'curved front wall'}
              onChange={(v) => set({ scoop: v / 100 })}
            />
            <div>
              <GroupLabel>Label shelf</GroupLabel>
              <SegmentedControl
                label="Label shelf"
                value={p.labelTab}
                options={LABEL_OPTIONS}
                onChange={(v) => set({ labelTab: v })}
                size="xs"
                className="flex w-full"
              />
            </div>
            {p.labelTab !== 'none' && (
              <NumberStepper
                label="Shelf depth"
                value={p.labelTabDepthMm}
                min={L.minLabelTabDepthMm}
                max={L.maxLabelTabDepthMm}
                step={1}
                allowDecimal
                suffix="mm"
                hint="12 mm fits most label tape"
                onChange={(v) => set({ labelTabDepthMm: v })}
              />
            )}
          </div>
        </Section>
      )}

      <Section title="Base">
        <div className="space-y-2.5">
          <Switch
            checked={p.magnetHoles}
            onChange={(v) => set({ magnetHoles: v })}
            label="Magnet holes"
            description="Pockets for 6 × 2 mm disc magnets, to hold the bin to a magnetic baseplate."
          />
          <Switch
            checked={p.screwHoles}
            onChange={(v) => set({ screwHoles: v })}
            label="Screw holes"
            description="3 mm holes to screw the bin down to the baseplate with M3 screws."
          />
          {holes && (
            <div>
              <GroupLabel>Holes in</GroupLabel>
              <SegmentedControl
                label="Holes in"
                value={p.holePlacement}
                options={PLACEMENT_OPTIONS}
                onChange={(v) => set({ holePlacement: v })}
                size="xs"
                className="flex w-full"
              />
            </div>
          )}
          {p.magnetHoles && (
            <>
              <Grid2>
                <NumberStepper
                  label="Magnet hole size"
                  value={p.magnetHoleDiameterMm}
                  min={L.minMagnetDiameterMm}
                  max={L.maxMagnetDiameterMm}
                  step={0.1}
                  allowDecimal
                  suffix="mm"
                  onChange={(v) => set({ magnetHoleDiameterMm: v })}
                />
                <NumberStepper
                  label="Magnet hole depth"
                  value={p.magnetHoleDepthMm}
                  min={L.minMagnetDepthMm}
                  max={L.maxMagnetDepthMm}
                  step={0.1}
                  allowDecimal
                  suffix="mm"
                  onChange={(v) => set({ magnetHoleDepthMm: v })}
                />
              </Grid2>
              <Hint>
                {GRIDFINITY_SPEC.hardware.magnetHoleDiameterMm} ×{' '}
                {GRIDFINITY_SPEC.hardware.magnetHoleDepthMm} mm suits 6 × 2 mm magnets. Go 0.1 mm
                smaller for a tighter press fit.
              </Hint>
            </>
          )}
        </div>
      </Section>

      <Section title="Walls and detail" collapsible defaultOpen={false}>
        <div className="space-y-2.5">
          {open && (
            <NumberStepper
              label="Wall thickness"
              value={p.wallMm}
              min={L.minWallMm}
              max={L.maxWallMm}
              step={0.05}
              allowDecimal
              suffix="mm"
              hint={`standard ${DEFAULT_BIN_PARAMS.wallMm} mm`}
              onChange={(v) => set({ wallMm: v })}
            />
          )}
          <div>
            <GroupLabel hint="smoothness of curves">Curve detail</GroupLabel>
            <SegmentedControl
              label="Curve detail"
              value={p.quality}
              options={QUALITY_OPTIONS}
              onChange={(v) => set({ quality: v })}
              size="xs"
              className="flex w-full"
            />
          </div>
          <Button
            variant="ghost"
            size="sm"
            icon={<RotateCcw size={13} aria-hidden="true" />}
            onClick={resetDetails}
            className="-ml-1.5"
          >
            Reset all but size to standard
          </Button>
        </div>
      </Section>
    </div>
  );
}
