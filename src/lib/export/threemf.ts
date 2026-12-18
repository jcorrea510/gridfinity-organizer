/**
 * 3MF writer (3D Manufacturing Format, core specification 1.3).
 *
 * A 3MF file is a ZIP package holding an XML model. Unlike STL it states its
 * units (millimetres), names each object and stores shared vertices, so the
 * mesh arrives in the slicer exactly as generated. Several objects can be
 * placed on one build plate; Bambu Studio, PrusaSlicer, OrcaSlicer and Cura all
 * import it.
 */
import type { MeshData } from '@/lib/bin-generator/generate';
import { createZip } from '@/lib/export/zip';

export interface ThreeMfObject {
  name: string;
  mesh: MeshData;
  /** Placement on the build plate (mm). The mesh's own origin is kept. */
  offset?: { x: number; y: number; z?: number };
}

function escapeXml(s: string): string {
  return (
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      // Drop characters that XML 1.0 does not allow (control characters, lone
      // surrogates). Matched by code point, so emoji and other characters
      // outside the BMP are kept.
      // eslint-disable-next-line no-control-regex
      .replace(/[^\x09\x0a\x0d\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
  );
}

/**
 * Shortest decimal that reads back as exactly the same float32 coordinate, so
 * the slicer gets the mesh bit for bit (and no two vertices can collapse).
 */
function coord(v: number): string {
  if (v === 0 || !Number.isFinite(v)) return '0';
  for (let digits = 6; digits < 9; digits++) {
    const s = v.toPrecision(digits);
    if (Math.fround(Number(s)) === v) return String(Number(s));
  }
  return String(Number(v.toPrecision(9)));
}

/** A placement offset (a double, not a float32), to 0.1 µm. */
function offset(v: number): string {
  const r = Math.round(v * 10000) / 10000;
  return Object.is(r, -0) || !Number.isFinite(r) ? '0' : String(r);
}

function modelXml(objects: readonly ThreeMfObject[], title: string): string {
  const parts: string[] = [];
  parts.push('<?xml version="1.0" encoding="UTF-8"?>');
  parts.push(
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">',
  );
  parts.push(`<metadata name="Title">${escapeXml(title)}</metadata>`);
  parts.push('<metadata name="Application">Gridfinity Organizer</metadata>');
  parts.push('<resources>');
  objects.forEach((obj, i) => {
    const { positions: p, indices } = obj.mesh;
    parts.push(`<object id="${i + 1}" type="model" name="${escapeXml(obj.name)}"><mesh><vertices>`);
    const verts: string[] = [];
    for (let v = 0; v < p.length; v += 3) {
      verts.push(`<vertex x="${coord(p[v]!)}" y="${coord(p[v + 1]!)}" z="${coord(p[v + 2]!)}"/>`);
    }
    parts.push(verts.join(''));
    parts.push('</vertices><triangles>');
    const tris: string[] = [];
    for (let t = 0; t < indices.length; t += 3) {
      tris.push(`<triangle v1="${indices[t]}" v2="${indices[t + 1]}" v3="${indices[t + 2]}"/>`);
    }
    parts.push(tris.join(''));
    parts.push('</triangles></mesh></object>');
  });
  parts.push('</resources><build>');
  objects.forEach((obj, i) => {
    const o = obj.offset ?? { x: 0, y: 0 };
    parts.push(
      `<item objectid="${i + 1}" transform="1 0 0 0 1 0 0 0 1 ${offset(o.x)} ${offset(o.y)} ${offset(o.z ?? 0)}"/>`,
    );
  });
  parts.push('</build></model>');
  return parts.join('\n');
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`;

const RELS = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;

/** Package one or more meshes as a .3mf file. */
export function meshesTo3mf(
  objects: readonly ThreeMfObject[],
  title = 'Gridfinity bins',
): Uint8Array<ArrayBuffer> {
  if (objects.length === 0) throw new Error('Nothing to export');
  return createZip([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: RELS },
    { name: '3D/3dmodel.model', data: modelXml(objects, title) },
  ]);
}
