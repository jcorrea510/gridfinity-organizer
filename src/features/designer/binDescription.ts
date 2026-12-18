/**
 * Plain-language description of a bin, read by screen readers as the text
 * alternative of the 3D preview.
 */
import { binEnvelopeMm, type BinParams } from '@/lib/bin-generator/params';

const mm = (v: number) => `${(Math.round(v * 10) / 10).toLocaleString()} mm`;

const LABEL_TEXT: Record<BinParams['labelTab'], string> = {
  none: '',
  full: 'a label shelf across the back',
  left: 'a label shelf at the back left',
  center: 'a label shelf at the back centre',
  right: 'a label shelf at the back right',
};

function sentence(parts: string[]): string {
  const list = parts.filter(Boolean);
  if (list.length === 0) return '';
  if (list.length === 1) return list[0]!;
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]!}`;
}

/** E.g. "2 by 2 bin, 6U tall with a stacking lip: 83.5 × 83.5 × 46.4 mm. One compartment…" */
export function describeBinForScreenReader(p: BinParams): string {
  const env = binEnvelopeMm(p);
  const size = `${mm(env.widthMm)} wide, ${mm(env.depthMm)} deep and ${mm(env.heightMm)} tall`;
  const out: string[] = [];

  if (p.solid) {
    out.push(`Solid ${p.gridX} by ${p.gridY} spacer block, ${p.heightUnits}U: ${size}.`);
  } else {
    out.push(
      `${p.gridX} by ${p.gridY} bin, ${p.heightUnits}U${p.stackingLip ? ' with a stacking lip' : ''}: ${size}.`,
    );
    const count = p.compartmentsX * p.compartmentsY;
    const compartments =
      count === 1
        ? 'One compartment'
        : `${count} compartments, ${p.compartmentsX} across and ${p.compartmentsY} front to back`;
    const extras = [p.scoop > 0 ? 'a finger scoop at the front' : '', LABEL_TEXT[p.labelTab]];
    const withText = sentence(extras);
    out.push(`${compartments}${withText ? ` with ${withText}` : ''}.`);
  }

  const holes = sentence([p.magnetHoles ? 'magnet' : '', p.screwHoles ? 'screw' : '']);
  if (holes) {
    out.push(
      `${holes[0]!.toUpperCase()}${holes.slice(1)} holes ${p.holePlacement === 'corners' ? 'in the outer corners' : 'under every cell'}.`,
    );
  }
  return out.join(' ');
}
