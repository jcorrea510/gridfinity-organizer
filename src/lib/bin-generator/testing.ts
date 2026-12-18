/**
 * Test-only helpers for measuring generated bins. Not imported by the app.
 *
 * They rebuild a Manifold from the exported print mesh (which also proves the
 * mesh itself is a closed 2-manifold) and measure it with planar slices.
 */
import Module, { type CrossSection, type Manifold, type ManifoldToplevel } from 'manifold-3d';
import type { MeshData } from '@/lib/bin-generator/generate';

export async function loadManifold(): Promise<ManifoldToplevel> {
  const wasm = await Module();
  wasm.setup();
  return wasm;
}

/** A Manifold built from a print mesh. Throws if the mesh is not a closed 2-manifold. */
export function toManifold(wasm: ManifoldToplevel, mesh: MeshData): Manifold {
  return new wasm.Manifold(
    new wasm.Mesh({ numProp: 3, vertProperties: mesh.positions, triVerts: mesh.indices }),
  );
}

export interface Loop {
  points: [number, number][];
  /** Signed area: positive for outer boundaries, negative for holes. */
  area: number;
  min: [number, number];
  max: [number, number];
  width: number;
  depth: number;
  centre: [number, number];
}

function loopOf(points: [number, number][]): Loop {
  let area = 0;
  const min: [number, number] = [Infinity, Infinity];
  const max: [number, number] = [-Infinity, -Infinity];
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[(i + 1) % points.length]!;
    area += x0 * y1 - x1 * y0;
    min[0] = Math.min(min[0], x0);
    min[1] = Math.min(min[1], y0);
    max[0] = Math.max(max[0], x0);
    max[1] = Math.max(max[1], y0);
  }
  return {
    points,
    area: area / 2,
    min,
    max,
    width: max[0] - min[0],
    depth: max[1] - min[1],
    centre: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2],
  };
}

/** The boundary loops of a cross-section, largest first. */
export function loopsOf(cs: CrossSection): Loop[] {
  const loops = cs.toPolygons().map((poly) => loopOf(poly.map(([x, y]) => [x, y])));
  cs.delete();
  return loops.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
}

/** Loops of the horizontal slice at height z. */
export function sliceAt(m: Manifold, z: number): Loop[] {
  return loopsOf(m.slice(z));
}

/**
 * Loops of the vertical slice through x = `x`, in (y, z) coordinates (the
 * bin's side profile seen from +X).
 */
export function sideProfileAt(m: Manifold, x: number): Loop[] {
  // Map (x, y, z) to (y, z, x - offset): a cyclic rotation (column-major), so
  // the horizontal slice at 0 is the plane x = offset.
  const moved = m.translate([-x, 0, 0]);
  const turned = moved.transform([0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1]);
  const loops = loopsOf(turned.slice(0));
  moved.delete();
  turned.delete();
  return loops;
}

/**
 * Corner radius of a rounded rectangle loop, from how far its 45° corner
 * vertex sits from the corner of its bounding box. Needs an even number of
 * segments per corner (true for every quality setting).
 */
export function cornerRadius(loop: Loop): number {
  let best = -Infinity;
  for (const [x, y] of loop.points) best = Math.max(best, x - loop.min[0] + (y - loop.min[1]));
  // A rounded square of size s and radius r reaches x + y = 2(s - r) + r√2 at 45°.
  const s = (loop.width + loop.depth) / 2;
  return (2 * s - best) / (2 - Math.SQRT2);
}

/** Distance from `c` to the nearest edge of a closed polygon loop. */
export function inscribedRadius(loop: Loop, c: [number, number]): number {
  let best = Infinity;
  const pts = loop.points;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[(i + 1) % pts.length]!;
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((c[0] - ax) * dx + (c[1] - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(ax + t * dx - c[0], ay + t * dy - c[1]));
  }
  return best;
}

export interface Overhang {
  z: number;
  /** z component of the unit normal. */
  nz: number;
  area: number;
}

/**
 * Downward-facing triangles that overhang more than `maxAngleDeg` from the
 * vertical (45° is the usual unsupported limit for FDM printing).
 */
export function overhangs(mesh: MeshData, maxAngleDeg = 45): Overhang[] {
  const limit = -Math.sin((maxAngleDeg * Math.PI) / 180) - 1e-3;
  const { positions: p, indices } = mesh;
  const out: Overhang[] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t]! * 3;
    const b = indices[t + 1]! * 3;
    const c = indices[t + 2]! * 3;
    const ux = p[b]! - p[a]!;
    const uy = p[b + 1]! - p[a + 1]!;
    const uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!;
    const vy = p[c + 1]! - p[a + 1]!;
    const vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9) continue;
    if (nz / len < limit) {
      out.push({
        z: Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!),
        nz: nz / len,
        area: len / 2,
      });
    }
  }
  return out;
}
