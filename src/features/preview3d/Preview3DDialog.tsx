import { useMemo, useState } from 'react';
import { RotateCcw, RotateCw } from 'lucide-react';
import { IconButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { binColorVar } from '@/config/palette';
import { binDisplayName } from '@/lib/layout/factory';
import { formatFootprintLength, formatLength } from '@/lib/gridfinity/measurement';
import { type Box, boxFaces, buildScene, type Face } from '@/lib/preview/isometric';
import { useLayoutStats } from '@/hooks/useLayoutStats';
import { useActiveLayout, useLayoutStore } from '@/state/layoutStore';
import { useMeasurementPrefs } from '@/state/prefsStore';
import { useUiStore } from '@/state/uiStore';
import type { Bin } from '@/types/layout';

const SHADE: Record<Face['kind'], number> = { top: 0, side: 14, front: 26 };

function toPoints(face: Face): string {
  return face.points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
}

function faceFill(kind: Face['kind'], bin: Bin | null, selected: boolean): string {
  const base = bin
    ? bin.color === 'neutral'
      ? 'var(--bin-body)'
      : `color-mix(in srgb, ${binColorVar(bin.color)} 32%, var(--bin-body))`
    : 'var(--plate)';
  const tinted = selected ? `color-mix(in srgb, var(--accent) 35%, ${base})` : base;
  return SHADE[kind] === 0 ? tinted : `color-mix(in srgb, black ${SHADE[kind]}%, ${tinted})`;
}

function BoxShape({ box, bin, selected }: { box: Box; bin: Bin | null; selected?: boolean }) {
  const faces = boxFaces(box);
  // Inset cavity on the top face so bins read as open containers.
  const inset = Math.min(2.2, (box.x1 - box.x0) / 5, (box.y1 - box.y0) / 5);
  const cavity =
    bin && box.z1 - box.z0 > 3
      ? boxFaces({
          ...box,
          x0: box.x0 + inset,
          x1: box.x1 - inset,
          y0: box.y0 + inset,
          y1: box.y1 - inset,
        })[2]
      : null;
  return (
    <g>
      {bin && <title>{`${binDisplayName(bin)} — ${bin.w}×${bin.d}, ${bin.h}U`}</title>}
      {faces.map((f) => (
        <polygon
          key={f.kind}
          points={toPoints(f)}
          style={{ fill: faceFill(f.kind, bin, !!selected) }}
          stroke="var(--bin-wall)"
          strokeWidth={0.35}
          strokeLinejoin="round"
        />
      ))}
      {cavity && (
        <polygon
          points={toPoints(cavity)}
          style={{ fill: `color-mix(in srgb, black 10%, ${faceFill('top', bin, !!selected)})` }}
          stroke="var(--bin-wall)"
          strokeWidth={0.25}
        />
      )}
    </g>
  );
}

export function Preview3DDialog() {
  const open = useUiStore((s) => s.dialog === 'preview3d');
  const close = useUiStore((s) => s.closeDialog);
  if (!open) return null;
  return <Preview3D onClose={close} />;
}

function Preview3D({ onClose }: { onClose: () => void }) {
  const layout = useActiveLayout();
  const stats = useLayoutStats();
  const selection = useLayoutStore((s) => s.selection);
  const prefs = useMeasurementPrefs();
  const [turns, setTurns] = useState(0);
  const scene = useMemo(() => (layout ? buildScene(layout, turns) : null), [layout, turns]);
  const selected = useMemo(() => new Set(selection), [selection]);
  if (!layout || !scene || !stats) return null;

  const pad = 12;
  const { minX, minY, maxX, maxY } = scene.bounds;
  const viewBox = `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`;
  // Isometric views look at a corner; each quarter turn moves to the next one.
  const directions = ['front-right', 'back-right', 'back-left', 'front-left'];

  return (
    <Dialog
      open
      onClose={onClose}
      title="3D preview"
      description={`${layout.name} · ${formatFootprintLength(stats.widthMm, stats.depthMm, prefs.lengthUnit)} · ${formatLength(stats.overallHeightMm, prefs.lengthUnit)} tall overall`}
      width={880}
    >
      <div className="relative rounded-[8px] border border-line bg-[var(--canvas-bg)]">
        <svg
          viewBox={viewBox}
          className="block h-[min(62vh,560px)] w-full"
          role="img"
          aria-label={`Isometric view of ${layout.name} with ${layout.bins.length} bins, seen from the ${directions[turns]}`}
        >
          {scene.plate ? (
            <BoxShape box={scene.plate} bin={null} />
          ) : (
            <polygon
              points={toPoints(boxFaces(scene.floor)[2]!)}
              fill="none"
              stroke="var(--text-3)"
              strokeDasharray="4 3"
              strokeWidth={0.6}
            />
          )}
          {scene.bins.map(({ box, bin }) => (
            <BoxShape key={box.id} box={box} bin={bin} selected={selected.has(bin.id)} />
          ))}
        </svg>
        <div className="absolute top-2 right-2 flex items-center gap-0.5 rounded-[7px] border border-line bg-surface/95 p-0.5 shadow-sm">
          <IconButton
            label="Rotate view left"
            icon={<RotateCcw size={14} />}
            onClick={() => setTurns((t) => (t + 3) % 4)}
          />
          <span className="px-1 text-[11.5px] text-fg-3">from {directions[turns]}</span>
          <IconButton
            label="Rotate view right"
            icon={<RotateCw size={14} />}
            onClick={() => setTurns((t) => (t + 1) % 4)}
          />
        </div>
      </div>
      <p className="mt-2 text-[11.5px] text-fg-3">
        True-scale isometric view of seated bins, including stacking lips and the baseplate. Hover a
        bin to see its name. Selected bins are highlighted.
      </p>
    </Dialog>
  );
}
