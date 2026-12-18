/**
 * Parameter controls for the bin designer.
 */
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { FieldLabel, NumberStepper, SegmentedControl, Switch } from '@/components/ui/Field';
import { Section } from '@/components/ui/Section';
import { GRIDFINITY_SPEC } from '@/config/gridfinity';
import { binHeightMm, binOuterMm } from '@/lib/gridfinity/dimensions';
import {
  DEFAULT_BIN_PARAMS,
  DESIGN_LIMITS as L,
  type HolePlacement,
  type LabelTabStyle,
  type MeshQuality,
} from '@/lib/bin-generator/params';
import { DESIGN_PRESETS } from '@/lib/bin-generator/presets';
import { cn } from '@/lib/utils/cn';
import { useDesignStore } from '@/state/designStore';

const mm = (v: number) => `${Math.round(v * 10) / 10} mm`;

const LABEL_OPTIONS: { value: LabelTabStyle; label: string; title: string }[] = [
  { value: 'none', label: 'None', title: 'No label shelf' },
  { value: 'full', label: 'Full', title: 'Label shelf across each compartment' },
  { value: 'left', label: 'Left', title: 'Label shelf on the left' },
  { value: 'center', label: 'Mid', title: 'Label shelf in the middle' },
  { value: 'right', label: 'Right', title: 'Label shelf on the right' },
];

const QUALITY_OPTIONS: { value: MeshQuality; label: string; title: string }[] = [
  { value: 'draft', label: 'Draft', title: 'Fewer triangles, fastest' },
  { value: 'normal', label: 'Normal', title: 'Smooth enough for printing' },
  { value: 'fine', label: 'Fine', title: 'Smoothest curves, larger files' },
];

const PLACEMENT_OPTIONS: { value: HolePlacement; label: string }[] = [
  { value: 'all', label: 'Every cell' },
  { value: 'corners', label: 'Corners only' },
];

function Grid2({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-2">{children}</div>;
}

export function PresetChips({ onPick }: { onPick?: () => void }) {
  const newDraft = useDesignStore((s) => s.newDraft);
  return (
    <div className="flex flex-wrap gap-1.5">
      {DESIGN_PRESETS.map((p) => (
        <button
          key={p.label}
          type="button"
          title={p.hint}
          onClick={() => {
            newDraft(p.params);
            onPick?.();
          }}
          className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[12px] font-medium text-fg-2 transition-colors hover:border-line-strong hover:bg-surface-3 hover:text-fg"
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

export function DesignerParams({ className }: { className?: string }) {
  const p = useDesignStore((s) => s.draft.params);
  const set = useDesignStore((s) => s.setDraftParams);
  const open = !p.solid;
  const compartments = p.compartmentsX * p.compartmentsY;
  const holes = p.magnetHoles || p.screwHoles;
  const bodyMm = binHeightMm(p.heightUnits, false);
  const totalMm = binHeightMm(p.heightUnits, p.stackingLip && !p.solid);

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
            min={L.minHeightUnits}
            max={L.maxHeightUnits}
            suffix="U"
            hint={
              p.stackingLip && !p.solid
                ? `${mm(bodyMm)} + ${GRIDFINITY_SPEC.stackingLip.heightMm} mm lip = ${mm(totalMm)}`
                : mm(totalMm)
            }
            onChange={(v) => set({ heightUnits: v })}
          />
          <Switch
            checked={p.stackingLip && !p.solid}
            disabled={p.solid}
            onChange={(v) => set({ stackingLip: v })}
            label="Stacking lip"
            description="Lets another bin sit on top. Turn off to fit under a lid or a shallow drawer."
          />
          <Switch
            checked={p.solid}
            onChange={(v) => set({ solid: v })}
            label="Solid block"
            description="A filled spacer with no pocket."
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
                onChange={(v) => set({ compartmentsX: v })}
              />
              <NumberStepper
                label="Front to back"
                value={p.compartmentsY}
                min={1}
                max={L.maxCompartments}
                onChange={(v) => set({ compartmentsY: v })}
              />
            </Grid2>
            {compartments > 1 && (
              <Grid2>
                <NumberStepper
                  label="Divider"
                  value={p.dividerMm}
                  min={L.minDividerMm}
                  max={L.maxDividerMm}
                  step={0.2}
                  allowDecimal
                  suffix="mm"
                  onChange={(v) => set({ dividerMm: v })}
                />
                <NumberStepper
                  label="Lower dividers"
                  value={p.dividerDropMm}
                  min={0}
                  max={L.maxDividerDropMm}
                  step={1}
                  allowDecimal
                  suffix="mm"
                  hint="below rim"
                  onChange={(v) => set({ dividerDropMm: v })}
                />
              </Grid2>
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
              <FieldLabel>Label shelf</FieldLabel>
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
            description="Pockets for 6×2 mm disc magnets under each corner."
          />
          <Switch
            checked={p.screwHoles}
            onChange={(v) => set({ screwHoles: v })}
            label="Screw holes"
            description="3 mm holes for M3 screws into the baseplate."
          />
          {holes && (
            <div>
              <FieldLabel>Where</FieldLabel>
              <SegmentedControl
                label="Hole placement"
                value={p.holePlacement}
                options={PLACEMENT_OPTIONS}
                onChange={(v) => set({ holePlacement: v })}
                size="xs"
                className="flex w-full"
              />
            </div>
          )}
          {p.magnetHoles && (
            <Grid2>
              <NumberStepper
                label="Magnet hole"
                value={p.magnetHoleDiameterMm}
                min={L.minMagnetDiameterMm}
                max={L.maxMagnetDiameterMm}
                step={0.1}
                allowDecimal
                suffix="⌀"
                onChange={(v) => set({ magnetHoleDiameterMm: v })}
              />
              <NumberStepper
                label="Hole depth"
                value={p.magnetHoleDepthMm}
                min={L.minMagnetDepthMm}
                max={L.maxMagnetDepthMm}
                step={0.1}
                allowDecimal
                suffix="mm"
                onChange={(v) => set({ magnetHoleDepthMm: v })}
              />
            </Grid2>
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
              hint="0.95 is standard"
              onChange={(v) => set({ wallMm: v })}
            />
          )}
          <div>
            <FieldLabel hint="smoothness of curves">Detail</FieldLabel>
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
            icon={<RotateCcw size={13} />}
            onClick={() =>
              set({
                ...DEFAULT_BIN_PARAMS,
                gridX: p.gridX,
                gridY: p.gridY,
                heightUnits: p.heightUnits,
              })
            }
            className={cn('-ml-1.5')}
          >
            Reset other settings to standard
          </Button>
        </div>
      </Section>
    </div>
  );
}
