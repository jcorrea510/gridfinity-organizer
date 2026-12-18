/**
 * Binary STL writer.
 *
 * Binary STL is the most widely supported mesh format (Bambu Studio, PrusaSlicer,
 * Cura, OrcaSlicer…). Units are implicitly millimetres.
 */
import type { MeshData } from '@/lib/bin-generator/generate';

const HEADER_BYTES = 80;
const TRIANGLE_BYTES = 50;

/** Encode a triangle mesh as binary STL. `name` is written into the 80-byte header. */
export function meshToStl(mesh: MeshData, name = 'Gridfinity bin'): Uint8Array<ArrayBuffer> {
  const { positions: p, indices } = mesh;
  const count = Math.floor(indices.length / 3);
  const buffer = new ArrayBuffer(HEADER_BYTES + 4 + count * TRIANGLE_BYTES);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  // ASCII header. It must not start with "solid", or some readers treat the file as ASCII STL.
  const header = `Gridfinity Organizer - ${name}`
    .replace(/[^\x20-\x7e]/g, '?')
    .slice(0, HEADER_BYTES);
  for (let i = 0; i < header.length; i++) bytes[i] = header.charCodeAt(i);
  view.setUint32(HEADER_BYTES, count, true);

  let o = HEADER_BYTES + 4;
  for (let t = 0; t < count; t++) {
    const a = indices[t * 3]! * 3;
    const b = indices[t * 3 + 1]! * 3;
    const c = indices[t * 3 + 2]! * 3;
    const ax = p[a]!,
      ay = p[a + 1]!,
      az = p[a + 2]!;
    const bx = p[b]!,
      by = p[b + 1]!,
      bz = p[b + 2]!;
    const cx = p[c]!,
      cy = p[c + 1]!,
      cz = p[c + 2]!;
    // Facet normal from the winding (right-hand rule).
    const ux = bx - ax,
      uy = by - ay,
      uz = bz - az;
    const vx = cx - ax,
      vy = cy - ay,
      vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    for (const v of [nx, ny, nz, ax, ay, az, bx, by, bz, cx, cy, cz]) {
      view.setFloat32(o, v, true);
      o += 4;
    }
    view.setUint16(o, 0, true);
    o += 2;
  }
  return bytes;
}

/** Read a binary STL back (used by tests and for sanity checks). */
export function parseBinaryStl(bytes: Uint8Array): { triangles: number; vertices: Float32Array } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(HEADER_BYTES, true);
  if (bytes.byteLength !== HEADER_BYTES + 4 + count * TRIANGLE_BYTES) {
    throw new Error('Truncated STL');
  }
  const vertices = new Float32Array(count * 9);
  for (let t = 0; t < count; t++) {
    const base = HEADER_BYTES + 4 + t * TRIANGLE_BYTES + 12;
    for (let k = 0; k < 9; k++) vertices[t * 9 + k] = view.getFloat32(base + k * 4, true);
  }
  return { triangles: count, vertices };
}
