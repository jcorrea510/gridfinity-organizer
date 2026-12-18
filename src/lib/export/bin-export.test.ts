/**
 * Print files made from real generated bins: binary STL layout, 3MF package
 * structure (ZIP + OPC parts + core-spec XML) and that both carry the mesh
 * unchanged. Runs in jsdom for DOMParser; the WASM kernel loads there too.
 */
import type { ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateBin, type BinGeometry } from '@/lib/bin-generator/generate';
import { DEFAULT_BIN_PARAMS } from '@/lib/bin-generator/params';
import { loadManifold, toManifold } from '@/lib/bin-generator/testing';
import { meshToStl, parseBinaryStl } from '@/lib/export/stl';
import { meshesTo3mf } from '@/lib/export/threemf';
import { crc32, createZip } from '@/lib/export/zip';

let wasm: ManifoldToplevel;
let bin: BinGeometry;
let holes: BinGeometry;

beforeAll(async () => {
  wasm = await loadManifold();
  bin = generateBin(wasm, { ...DEFAULT_BIN_PARAMS, gridX: 2, gridY: 1, compartmentsX: 2 });
  holes = generateBin(wasm, {
    ...DEFAULT_BIN_PARAMS,
    gridX: 1,
    gridY: 1,
    heightUnits: 3,
    magnetHoles: true,
    screwHoles: true,
    quality: 'fine',
  });
});

interface ZipFile {
  name: string;
  data: Uint8Array;
  crc: number;
  flags: number;
  method: number;
}

/** A strict reader for our STORE-only ZIPs that cross-checks the central directory. */
function readZipStrict(bytes: Uint8Array): ZipFile[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = bytes.byteLength - 22;
  expect(view.getUint32(eocd, true)).toBe(0x06054b50);
  expect(view.getUint16(eocd + 4, true)).toBe(0); // this disk
  expect(view.getUint16(eocd + 6, true)).toBe(0); // central directory disk
  const count = view.getUint16(eocd + 8, true);
  expect(view.getUint16(eocd + 10, true)).toBe(count);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdStart = view.getUint32(eocd + 16, true);
  expect(view.getUint16(eocd + 20, true)).toBe(0); // no comment
  expect(cdStart + cdSize).toBe(eocd);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const files: ZipFile[] = [];
  let o = cdStart;
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(o, true)).toBe(0x02014b50);
    const flags = view.getUint16(o + 8, true);
    const method = view.getUint16(o + 10, true);
    const crc = view.getUint32(o + 16, true);
    const size = view.getUint32(o + 20, true);
    expect(view.getUint32(o + 24, true)).toBe(size); // stored: compressed = uncompressed
    const nameLen = view.getUint16(o + 28, true);
    const extraLen = view.getUint16(o + 30, true);
    const commentLen = view.getUint16(o + 32, true);
    const local = view.getUint32(o + 42, true);
    const name = decoder.decode(bytes.subarray(o + 46, o + 46 + nameLen));
    // The local header must agree with the central directory.
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    expect(view.getUint16(local + 6, true)).toBe(flags);
    expect(view.getUint16(local + 8, true)).toBe(method);
    expect(view.getUint32(local + 14, true)).toBe(crc);
    expect(view.getUint32(local + 18, true)).toBe(size);
    expect(view.getUint32(local + 22, true)).toBe(size);
    const localNameLen = view.getUint16(local + 26, true);
    const localExtra = view.getUint16(local + 28, true);
    expect(decoder.decode(bytes.subarray(local + 30, local + 30 + localNameLen))).toBe(name);
    const start = local + 30 + localNameLen + localExtra;
    const data = bytes.subarray(start, start + size);
    expect(crc32(data), `CRC of ${name}`).toBe(crc);
    files.push({ name, data, crc, flags, method });
    o += 46 + nameLen + extraLen + commentLen;
  }
  expect(o).toBe(eocd);
  return files;
}

function parseXml(bytes: Uint8Array): Document {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
  return doc;
}

describe('binary STL of a generated bin', () => {
  it('has an 80-byte header, a count and 50 bytes per triangle', () => {
    const stl = meshToStl(bin.print, 'Two compartments');
    const view = new DataView(stl.buffer);
    const header = new TextDecoder().decode(stl.subarray(0, 80));
    expect(header.startsWith('solid')).toBe(false);
    expect(header).toContain('Two compartments');
    expect(view.getUint32(80, true)).toBe(bin.triangleCount);
    expect(stl.byteLength).toBe(84 + 50 * bin.triangleCount);
    expect(parseBinaryStl(stl).triangles).toBe(bin.triangleCount);
  });

  it('stores unit outward normals that agree with the winding', () => {
    const stl = meshToStl(bin.print);
    const view = new DataView(stl.buffer);
    let volume = 0;
    for (let t = 0; t < bin.triangleCount; t++) {
      const o = 84 + 50 * t;
      const f = (k: number) => view.getFloat32(o + 4 * k, true);
      const n = [f(0), f(1), f(2)];
      const a = [f(3), f(4), f(5)];
      const b = [f(6), f(7), f(8)];
      const c = [f(9), f(10), f(11)];
      expect(Math.abs(Math.hypot(n[0]!, n[1]!, n[2]!) - 1)).toBeLessThan(1e-5);
      const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
      const v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
      const cross = [
        u[1]! * v[2]! - u[2]! * v[1]!,
        u[2]! * v[0]! - u[0]! * v[2]!,
        u[0]! * v[1]! - u[1]! * v[0]!,
      ];
      const len = Math.hypot(cross[0]!, cross[1]!, cross[2]!);
      if (len > 1e-6) {
        expect((cross[0]! * n[0]! + cross[1]! * n[1]! + cross[2]! * n[2]!) / len).toBeGreaterThan(
          0.999,
        );
      }
      // Divergence theorem: sum of signed tetrahedra = enclosed volume.
      volume +=
        (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) +
          a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) +
          a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) /
        6;
    }
    expect(volume / bin.volumeMm3).toBeCloseTo(1, 4);
  });

  it('keeps every vertex exactly (float32)', () => {
    const parsed = parseBinaryStl(meshToStl(holes.print));
    const { positions: p, indices } = holes.print;
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k]!;
      expect(parsed.vertices[k * 3]).toBe(p[i * 3]);
      expect(parsed.vertices[k * 3 + 1]).toBe(p[i * 3 + 1]);
      expect(parsed.vertices[k * 3 + 2]).toBe(p[i * 3 + 2]);
    }
  });
});

describe('3MF of generated bins', () => {
  const objects = () => [
    { name: 'Two compartments', mesh: bin.print, offset: { x: 60, y: 30 } },
    { name: 'Magnets & screws', mesh: holes.print, offset: { x: 150, y: 30 } },
  ];

  it('is a valid ZIP with the three OPC parts, content types first', () => {
    const files = readZipStrict(meshesTo3mf(objects(), 'Bins'));
    expect(files.map((f) => f.name)).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      '3D/3dmodel.model',
    ]);
    for (const f of files) expect(f.method).toBe(0);
  });

  it('declares its content types and the start-part relationship', () => {
    const files = readZipStrict(meshesTo3mf(objects()));
    const types = parseXml(files[0]!.data);
    const defaults = [...types.getElementsByTagName('Default')].map((d) => [
      d.getAttribute('Extension'),
      d.getAttribute('ContentType'),
    ]);
    expect(defaults).toContainEqual([
      'rels',
      'application/vnd.openxmlformats-package.relationships+xml',
    ]);
    expect(defaults).toContainEqual([
      'model',
      'application/vnd.ms-package.3dmanufacturing-3dmodel+xml',
    ]);
    const rels = parseXml(files[1]!.data).getElementsByTagName('Relationship');
    expect(rels).toHaveLength(1);
    expect(rels[0]!.getAttribute('Target')).toBe('/3D/3dmodel.model');
    expect(rels[0]!.getAttribute('Type')).toBe(
      'http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel',
    );
  });

  it('holds core-spec XML in millimetres that round-trips every mesh', () => {
    const files = readZipStrict(meshesTo3mf(objects(), 'Bins <test>'));
    const doc = parseXml(files[2]!.data);
    const model = doc.documentElement;
    expect(model.localName).toBe('model');
    expect(model.namespaceURI).toBe('http://schemas.microsoft.com/3dmanufacturing/core/2015/02');
    expect(model.getAttribute('unit')).toBe('millimeter');
    expect(model.getAttribute('requiredextensions')).toBeNull();
    const objs = [...doc.getElementsByTagName('object')];
    expect(objs.map((o) => o.getAttribute('name'))).toEqual([
      'Two compartments',
      'Magnets & screws',
    ]);
    const meshes = [bin.print, holes.print];
    objs.forEach((obj, k) => {
      expect(obj.getAttribute('type')).toBe('model');
      const mesh = meshes[k]!;
      const verts = [...obj.getElementsByTagName('vertex')];
      const tris = [...obj.getElementsByTagName('triangle')];
      expect(verts).toHaveLength(mesh.positions.length / 3);
      expect(tris).toHaveLength(mesh.indices.length / 3);
      // Coordinates read back as exactly the same float32 values.
      verts.forEach((v, i) => {
        for (const [k, a] of ['x', 'y', 'z'].entries()) {
          expect(Math.fround(Number(v.getAttribute(a)))).toBe(mesh.positions[i * 3 + k]);
        }
      });
      // Triangle indices are in range and distinct (a core-spec requirement).
      tris.forEach((t, i) => {
        const ids = ['v1', 'v2', 'v3'].map((a) => Number(t.getAttribute(a)));
        expect(ids).toEqual([
          mesh.indices[i * 3],
          mesh.indices[i * 3 + 1],
          mesh.indices[i * 3 + 2],
        ]);
        expect(new Set(ids).size).toBe(3);
        for (const id of ids) expect(id).toBeLessThan(verts.length);
      });
    });
    const items = [...doc.getElementsByTagName('item')];
    expect(items.map((i) => i.getAttribute('objectid'))).toEqual(['1', '2']);
    expect(items[1]!.getAttribute('transform')).toBe('1 0 0 0 1 0 0 0 1 150 30 0');
  });

  it('rebuilds as a closed solid from the written coordinates', () => {
    const files = readZipStrict(meshesTo3mf([{ name: 'Bin', mesh: holes.print }]));
    const doc = parseXml(files[2]!.data);
    const positions = new Float32Array(
      [...doc.getElementsByTagName('vertex')].flatMap((v) =>
        ['x', 'y', 'z'].map((a) => Number(v.getAttribute(a))),
      ),
    );
    const indices = new Uint32Array(
      [...doc.getElementsByTagName('triangle')].flatMap((t) =>
        ['v1', 'v2', 'v3'].map((a) => Number(t.getAttribute(a))),
      ),
    );
    const solid = toManifold(wasm, { positions, indices });
    expect(solid.status()).toBe('NoError');
    expect(solid.genus()).toBe(0);
    expect(solid.volume() / holes.volumeMm3).toBeCloseTo(1, 4);
    solid.delete();
  });
});

describe('zip', () => {
  it('flags UTF-8 names and stores them as UTF-8', () => {
    const files = readZipStrict(createZip([{ name: 'Café bins/étagère.stl', data: 'x' }]));
    expect(files[0]!.name).toBe('Café bins/étagère.stl');
    expect(files[0]!.flags & 0x0800).toBe(0x0800);
  });

  it('writes valid DOS dates for any year', () => {
    for (const date of [
      new Date(1975, 0, 1),
      new Date(2026, 11, 18, 23, 59, 59),
      new Date(2150, 5, 1),
    ]) {
      const zip = createZip([{ name: 'a', data: 'x', date }]);
      const view = new DataView(zip.buffer);
      const dosDate = view.getUint16(12, true);
      const year = 1980 + (dosDate >> 9);
      const month = (dosDate >> 5) & 15;
      const day = dosDate & 31;
      expect(year).toBeGreaterThanOrEqual(1980);
      expect(year).toBeLessThanOrEqual(2107);
      expect(month).toBeGreaterThanOrEqual(1);
      expect(month).toBeLessThanOrEqual(12);
      expect(day).toBeGreaterThanOrEqual(1);
    }
  });

  it('refuses duplicate names', () => {
    expect(() =>
      createZip([
        { name: 'a.stl', data: 'x' },
        { name: 'a.stl', data: 'y' },
      ]),
    ).toThrow();
  });
});
