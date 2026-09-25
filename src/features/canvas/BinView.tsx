import { type CSSProperties, memo } from 'react';
import { binColorVar } from '@/config/palette';
import { binWorldRect } from '@/lib/canvas/coords';
import { binDisplayName } from '@/lib/layout/factory';
import type { Bin } from '@/types/layout';

export interface BinViewProps {
  bin: Bin;
  selected?: boolean;
  conflict?: boolean;
  dimmed?: boolean;
  /** Rendered as a faint placeholder (its original position while dragging). */
  ghost?: boolean;
  dragging?: boolean;
  invalid?: boolean;
}

/**
 * Visual representation of a Gridfinity bin, drawn at its true physical size
 * in world space: outer wall, inner floor, a label tab on the front edge (its
 * side follows the rotation), name/contents, footprint and a height cue.
 *
 * Memoised: with immutable layout updates, only bins whose data or state
 * changed re-render — essential for layouts with hundreds of bins.
 */
export const BinView = memo(function BinView({
  bin,
  selected = false,
  conflict = false,
  dimmed = false,
  ghost = false,
  dragging = false,
  invalid = false,
}: BinViewProps) {
  const r = binWorldRect(bin);
  const hasName = bin.name.trim() !== '';
  const style = {
    transform: `translate(${r.left}px, ${r.top}px)`,
    width: r.width,
    height: r.height,
    '--bin-depth': Math.min(bin.h, 12),
    '--bin-color': binColorVar(bin.color),
  } as CSSProperties;

  return (
    <div
      id={`bin-${bin.id}`}
      data-bin-id={ghost || dragging ? undefined : bin.id}
      className="bin"
      data-selected={selected}
      data-conflict={conflict && !dragging}
      data-dimmed={dimmed}
      data-ghost={ghost}
      data-dragging={dragging}
      data-invalid={invalid}
      data-color={bin.color}
      data-rot={bin.rotation}
      style={style}
      role="img"
      aria-label={`${binDisplayName(bin)}, ${bin.w} by ${bin.d}, ${bin.h}U, column ${bin.x}, row ${bin.y}${selected ? ', selected' : ''}${conflict ? ', overlapping' : ''}`}
    >
      <div className="bin-floor">
        <div className="bin-name" data-placeholder={!hasName}>
          {hasName ? bin.name : 'Untitled bin'}
        </div>
        {bin.contents.trim() && <div className="bin-contents">{bin.contents}</div>}
        <div className="bin-meta">
          <span className="bin-size">
            {bin.w}×{bin.d}
          </span>
          <span className="bin-height" title={`${bin.h}U tall`}>
            <span className="bin-height-bar" aria-hidden="true" />
            {bin.h}U
          </span>
        </div>
      </div>
      <div className="bin-tab" aria-hidden="true" />
    </div>
  );
});
