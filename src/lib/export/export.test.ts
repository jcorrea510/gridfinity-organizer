import { describe, expect, it } from 'vitest';
import type { MeshData } from '@/lib/bin-generator/generate';
import { meshToStl, parseBinaryStl } from '@/lib/export/stl';
import { meshesTo3mf } from '@/lib/export/threemf';
import { crc32, createZip, uniqueName } from '@/lib/export/zip';

/** A unit tetrahedron, wound counter-clockwise from outside. */
const tetra: MeshData = {
  positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10]),
  indices: new Uint32Array([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]),
};

const text = (b: Uint8Array) => new TextDecoder().decode(b);

/** Minimal reader for STORE-only zips (enough to check our own output). */
function readZip(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files = new Map<string, Uint8Array>();
  let o = 0;
  while (view.getUint32(o, true) === 0x04034b50) {
    const size = view.getUint32(o + 18, true);
    const nameLen = view.getUint16(o + 26, true);
    const extraLen = view.getUint16(o + 28, true);
    const name = text(bytes.subarray(o + 30, o + 30 + nameLen));
    const start = o + 30 + nameLen + extraLen;
    files.set(name, bytes.subarray(start, start + size));
    o = start + size;
  }
  return files;
}

describe('binary STL', () => {
  it('writes a header, count and one record per triangle', () => {
    const bytes = meshToStl(tetra, 'Test bin');
    expect(bytes.byteLength).toBe(84 + 4 * 50);
    expect(text(bytes.subarray(0, 5))).not.toBe('solid');
    const parsed = parseBinaryStl(bytes);
    expect(parsed.triangles).toBe(4);
    expect(Array.from(parsed.vertices.slice(0, 9))).toEqual([0, 0, 0, 0, 10, 0, 10, 0, 0]);
  });

  it('computes outward facet normals', () => {
    const view = new DataView(meshToStl(tetra).buffer);
    // First facet lies in z = 0 and faces down.
    expect(view.getFloat32(84 + 8, true)).toBeCloseTo(-1);
  });
});

describe('zip', () => {
  it('matches the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('stores files that can be read back', () => {
    const zip = createZip([
      { name: 'a.txt', data: 'hello' },
      { name: 'dir/b.bin', data: new Uint8Array([1, 2, 3]) },
    ]);
    const files = readZip(zip);
    expect(text(files.get('a.txt')!)).toBe('hello');
    expect(Array.from(files.get('dir/b.bin')!)).toEqual([1, 2, 3]);
    // End of central directory record is present.
    const view = new DataView(zip.buffer);
    expect(view.getUint32(zip.byteLength - 22, true)).toBe(0x06054b50);
  });

  it('makes names unique', () => {
    const used = new Set<string>();
    expect(uniqueName('bin.stl', used)).toBe('bin.stl');
    expect(uniqueName('bin.stl', used)).toBe('bin (2).stl');
    expect(uniqueName('bin.stl', used)).toBe('bin (3).stl');
  });
});

describe('3MF', () => {
  it('packages a model in millimetres with the required parts', () => {
    const files = readZip(meshesTo3mf([{ name: 'Bin <1> & co', mesh: tetra }], 'Test'));
    expect([...files.keys()].sort()).toEqual([
      '3D/3dmodel.model',
      '[Content_Types].xml',
      '_rels/.rels',
    ]);
    const model = text(files.get('3D/3dmodel.model')!);
    expect(model).toContain('unit="millimeter"');
    expect(model).toContain('Bin &lt;1&gt; &amp; co');
    expect(model.match(/<vertex /g)).toHaveLength(4);
    expect(model.match(/<triangle /g)).toHaveLength(4);
    expect(text(files.get('_rels/.rels')!)).toContain('/3D/3dmodel.model');
  });

  it('keeps emoji in names but drops characters XML can’t hold', () => {
    const files = readZip(meshesTo3mf([{ name: 'Bits 🔩\u0001\ud800!', mesh: tetra }], 'Test'));
    expect(text(files.get('3D/3dmodel.model')!)).toContain('name="Bits 🔩!"');
  });

  it('refuses an empty export', () => {
    expect(() => meshesTo3mf([])).toThrow();
  });
});
