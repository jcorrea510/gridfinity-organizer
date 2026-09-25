import { cn } from '@/lib/utils/cn';

const BOX = 22;

/**
 * Tiny glyph of a w × d footprint: a rounded outline in the right proportions
 * with faint cell divisions.
 */
export function Footprint({ w, d, className }: { w: number; d: number; className?: string }) {
  const max = Math.max(w, d, 2);
  const cell = (BOX - 2) / max;
  const width = w * cell;
  const height = d * cell;
  const x0 = (BOX - width) / 2;
  const y0 = (BOX - height) / 2;
  return (
    <svg
      width={BOX}
      height={BOX}
      viewBox={`0 0 ${BOX} ${BOX}`}
      className={cn('shrink-0', className)}
      aria-hidden="true"
    >
      <rect
        x={x0}
        y={y0}
        width={width}
        height={height}
        rx={Math.min(2.5, cell / 3)}
        className="fill-current stroke-current"
        fillOpacity={0.14}
        strokeWidth={1.1}
      />
      {Array.from({ length: w - 1 }, (_, i) => (
        <line
          key={`v${i}`}
          x1={x0 + (i + 1) * cell}
          x2={x0 + (i + 1) * cell}
          y1={y0 + 1}
          y2={y0 + height - 1}
          className="stroke-current"
          strokeOpacity={0.35}
          strokeWidth={0.75}
        />
      ))}
      {Array.from({ length: d - 1 }, (_, i) => (
        <line
          key={`h${i}`}
          y1={y0 + (i + 1) * cell}
          y2={y0 + (i + 1) * cell}
          x1={x0 + 1}
          x2={x0 + width - 1}
          className="stroke-current"
          strokeOpacity={0.35}
          strokeWidth={0.75}
        />
      ))}
    </svg>
  );
}
