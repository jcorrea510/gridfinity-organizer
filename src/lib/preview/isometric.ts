/**
 * Isometric projection of a layout for the 3D-style preview.
 *
 * Boxes are built from exact physical dimensions (mm) via the dimension
 * module, rotated in 90° steps around the layout centre, projected with a
 * standard 30° isometric projection, and ordered back-to-front with a
 * topological sort (a plain depth sort is not correct for boxes of different
 * sizes).
 */
import { GRIDFINITY_SPEC } from '@/config/gridfinity';
import {
  baseplateHeightMm,
  binOffsetMm,
  binOuterMm,
  gridSpanMm,
  seatedBinTopMm,
} from '@/lib/gridfinity/dimensions';
import type { Bin, Layout } from '@/types/layout';

export interface Box {
  id: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

export interface Point2 {
  x: number;
  y: number;
}

const COS30 = Math.cos(Math.PI / 6);
const SIN30 = 0.5;

/** Project a 3D point (mm). Larger x + y is closer to the viewer. */
export function project(x: number, y: number, z: number): Point2 {
  return { x: (x - y) * COS30, y: (x + y) * SIN30 - z };
}

/** Rotate a plan-space rectangle by `quarterTurns` × 90° inside a W × D area. */
export function rotateRect(box: Box, quarterTurns: number, width: number, depth: number): Box {
  const k = ((quarterTurns % 4) + 4) % 4;
  const { x0, x1, y0, y1 } = box;
  switch (k) {
    case 1: // 90° clockwise: (x, y) → (D − y, x)
      return { ...box, x0: depth - y1, x1: depth - y0, y0: x0, y1: x1 };
    case 2:
      return { ...box, x0: width - x1, x1: width - x0, y0: depth - y1, y1: depth - y0 };
    case 3:
      return { ...box, x0: y0, x1: y1, y0: width - x1, y1: width - x0 };
    default:
      return { ...box };
  }
}

/** Physical box of a seated bin (mm). */
export function binBox(bin: Bin, layout: Layout): Box {
  const { xMm, yMm } = binOffsetMm(bin);
  const extra =
    layout.settings.baseplateStyle === 'none'
      ? 0
      : baseplateHeightMm(layout.settings.baseplateStyle) - GRIDFINITY_SPEC.baseplateMinHeightMm;
  return {
    id: bin.id,
    x0: xMm,
    x1: xMm + binOuterMm(bin.w),
    y0: yMm,
    y1: yMm + binOuterMm(bin.d),
    z0: extra,
    z1: seatedBinTopMm(bin, layout.settings.baseplateStyle),
  };
}

function screenOverlap(a: Box, b: Box): boolean {
  // Screen-x extent is (x − y)·cos30: compare x − y ranges.
  const aMin = a.x0 - a.y1;
  const aMax = a.x1 - a.y0;
  const bMin = b.x0 - b.y1;
  const bMax = b.x1 - b.y0;
  return aMin < bMax && bMin < aMax;
}

/** True when `a` must be painted before `b`. */
function behind(a: Box, b: Box): boolean {
  return a.x1 <= b.x0 || a.y1 <= b.y0;
}

/**
 * Back-to-front paint order for boxes resting on a common plane.
 * O(n²); falls back to a depth sort for very large inputs.
 */
export function paintOrder(boxes: readonly Box[], maxExact = 1500): Box[] {
  const n = boxes.length;
  const depthKey = (b: Box) => b.x0 + b.y0 + b.x1 + b.y1;
  if (n > maxExact) return boxes.slice().sort((a, b) => depthKey(a) - depthKey(b));

  const edges: number[][] = Array.from({ length: n }, () => []);
  const indegree = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      if (!screenOverlap(a, b)) continue;
      const ab = behind(a, b);
      const ba = behind(b, a);
      if (ab && !ba) {
        edges[i]!.push(j);
        indegree[j]!++;
      } else if (ba && !ab) {
        edges[j]!.push(i);
        indegree[i]!++;
      }
    }
  }
  // Kahn's algorithm, preferring the farthest box among ready ones for stability.
  const ready = boxes.map((_, i) => i).filter((i) => indegree[i] === 0);
  const out: Box[] = [];
  while (ready.length > 0) {
    ready.sort((a, b) => depthKey(boxes[b]!) - depthKey(boxes[a]!));
    const i = ready.pop()!;
    out.push(boxes[i]!);
    for (const j of edges[i]!) {
      indegree[j]!--;
      if (indegree[j] === 0) ready.push(j);
    }
  }
  if (out.length < n) {
    // Cycles only arise from overlapping bins; append the rest by depth.
    const placed = new Set(out.map((b) => b.id));
    out.push(...boxes.filter((b) => !placed.has(b.id)).sort((a, b) => depthKey(a) - depthKey(b)));
  }
  return out;
}

export interface Face {
  points: Point2[];
  kind: 'top' | 'front' | 'side';
}

/** The three visible faces of a box (top, +y front, +x side). */
export function boxFaces(b: Box): Face[] {
  return [
    {
      kind: 'side',
      points: [
        project(b.x1, b.y0, b.z0),
        project(b.x1, b.y1, b.z0),
        project(b.x1, b.y1, b.z1),
        project(b.x1, b.y0, b.z1),
      ],
    },
    {
      kind: 'front',
      points: [
        project(b.x0, b.y1, b.z0),
        project(b.x1, b.y1, b.z0),
        project(b.x1, b.y1, b.z1),
        project(b.x0, b.y1, b.z1),
      ],
    },
    {
      kind: 'top',
      points: [
        project(b.x0, b.y0, b.z1),
        project(b.x1, b.y0, b.z1),
        project(b.x1, b.y1, b.z1),
        project(b.x0, b.y1, b.z1),
      ],
    },
  ];
}

export interface IsometricScene {
  plate: Box | null;
  /** Floor outline when there is no baseplate. */
  floor: Box;
  bins: { box: Box; bin: Bin }[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export function buildScene(layout: Layout, quarterTurns: number): IsometricScene {
  const width = gridSpanMm(layout.grid.cols);
  const depth = gridSpanMm(layout.grid.rows);
  const floor = rotateRect(
    { id: 'floor', x0: 0, x1: width, y0: 0, y1: depth, z0: 0, z1: 0 },
    quarterTurns,
    width,
    depth,
  );
  const plateH = baseplateHeightMm(layout.settings.baseplateStyle);
  const plate = plateH > 0 ? { ...floor, id: 'plate', z1: plateH } : null;
  const byId = new Map(layout.bins.map((b) => [b.id, b]));
  const boxes = layout.bins.map((b) => rotateRect(binBox(b, layout), quarterTurns, width, depth));
  const ordered = paintOrder(boxes);

  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const addBox = (b: Box) => {
    for (const x of [b.x0, b.x1]) {
      for (const y of [b.y0, b.y1]) {
        for (const z of [b.z0, b.z1]) {
          const p = project(x, y, z);
          bounds.minX = Math.min(bounds.minX, p.x);
          bounds.minY = Math.min(bounds.minY, p.y);
          bounds.maxX = Math.max(bounds.maxX, p.x);
          bounds.maxY = Math.max(bounds.maxY, p.y);
        }
      }
    }
  };
  addBox(floor);
  if (plate) addBox(plate);
  boxes.forEach(addBox);
  return {
    plate,
    floor,
    bins: ordered.map((box) => ({ box, bin: byId.get(box.id)! })),
    bounds,
  };
}
