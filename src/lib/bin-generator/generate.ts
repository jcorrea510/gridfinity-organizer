/**
 * Parametric Gridfinity bin geometry.
 *
 * Builds a watertight (manifold) solid with the Manifold CSG kernel
 * (https://github.com/elalish/manifold), so the exported STL / 3MF slices
 * without repairs. The model follows the conventions of Gridfinity Rebuilt
 * (https://github.com/kennetek/gridfinity-rebuilt-openscad) and the numbers in
 * `GRIDFINITY_SPEC`:
 *
 *  - Origin at the centre of the footprint, Z = 0 on the print bed. +X is to the
 *    right, +Y is toward the back of the bin. The front (scoop side) faces −Y,
 *    the label shelf sits against the back wall.
 *  - Each grid cell has a foot with the 0.8 / 1.8 / 2.15 mm 45° profile, 41.5 mm
 *    across at the top, joined by the base bridge up to 7 mm.
 *  - Walls run to 7·h mm. The optional stacking lip adds 4.4 mm and receives the
 *    feet of a bin stacked on top; a 45° ramp under it keeps it printable
 *    without supports.
 *  - Magnet pockets open on the underside; with screw holes as well, two 0.2 mm
 *    "sacrificial bridge" layers make the screw hole print cleanly above the
 *    magnet pocket.
 *
 * The function is pure: it takes the WASM module and parameters and returns
 * plain typed arrays, so it runs the same in a Web Worker, the main thread
 * and Node (tests).
 */
import type { CrossSection, Manifold, ManifoldToplevel, Vec2, Vec3 } from 'manifold-3d';
import { GRIDFINITY_SPEC as SPEC } from '@/config/gridfinity';
import { type BinParams, type MeshQuality, sanitizeBinParams } from '@/lib/bin-generator/params';

export interface MeshData {
  /** xyz triplets (mm). */
  positions: Float32Array;
  /** Triangle vertex indices, counter-clockwise seen from outside. */
  indices: Uint32Array;
  /** Per-vertex normals (preview meshes only). */
  normals?: Float32Array;
}

export interface BinGeometry {
  /** Print mesh: shared vertices, watertight. Use for STL / 3MF. */
  print: MeshData;
  /** Display mesh: vertices split along sharp edges, with smooth normals elsewhere. */
  preview: MeshData;
  volumeMm3: number;
  triangleCount: number;
  bounds: { min: Vec3; max: Vec3 };
}

export class BinGeometryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BinGeometryError';
  }
}

interface QualitySettings {
  /** Segments per 90° of a rounded corner. */
  cornerSegments: number;
  /** Segments per full circle (holes, scoop). */
  circleSegments: number;
}

const QUALITY: Record<MeshQuality, QualitySettings> = {
  draft: { cornerSegments: 4, circleSegments: 20 },
  normal: { cornerSegments: 8, circleSegments: 40 },
  fine: { cornerSegments: 16, circleSegments: 72 },
};

/** Geometry constants that are not part of the specification. */
export const GEOMETRY = {
  /** Flat land on top of the stacking lip so it is not a knife edge (mm). */
  lipTopLandMm: 0.6,
  /** Vertical lip of the label shelf's front edge (mm). */
  labelTabEdgeMm: 0.8,
  /** Layer height assumed for the sacrificial bridges over magnet pockets (mm). */
  bridgeLayerMm: 0.2,
  /** Screw hole depth from the underside (mm). */
  screwDepthMm: 6,
  /** Small overlap used so touching solids fuse instead of sharing a face (mm). */
  epsilon: 0.01,
} as const;

/* -------------------------------------------------------------------------- */
/* 2D helpers                                                                 */
/* -------------------------------------------------------------------------- */

/** Rounded rectangle centred on (cx, cy), counter-clockwise. */
export function roundedRect(
  w: number,
  h: number,
  r: number,
  segments: number,
  cx = 0,
  cy = 0,
): Vec2[] {
  const radius = Math.max(0, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4));
  const hw = w / 2;
  const hh = h / 2;
  if (radius < 0.05) {
    return [
      [cx - hw, cy - hh],
      [cx + hw, cy - hh],
      [cx + hw, cy + hh],
      [cx - hw, cy + hh],
    ];
  }
  const pts: Vec2[] = [];
  const corners: [number, number, number][] = [
    [cx + hw - radius, cy - hh + radius, -Math.PI / 2],
    [cx + hw - radius, cy + hh - radius, 0],
    [cx - hw + radius, cy + hh - radius, Math.PI / 2],
    [cx - hw + radius, cy - hh + radius, Math.PI],
  ];
  for (const [ox, oy, start] of corners) {
    for (let i = 0; i <= segments; i++) {
      const a = start + (i / segments) * (Math.PI / 2);
      pts.push([ox + radius * Math.cos(a), oy + radius * Math.sin(a)]);
    }
  }
  return pts;
}

/* -------------------------------------------------------------------------- */
/* Generator                                                                  */
/* -------------------------------------------------------------------------- */

/** Something with WASM memory that must be released. */
interface Disposable {
  delete(): void;
}

export function generateBin(wasm: ManifoldToplevel, input: BinParams): BinGeometry {
  const p = sanitizeBinParams(input);
  const { Manifold: M, CrossSection: CS } = wasm;
  const q = QUALITY[p.quality];
  const pool: Disposable[] = [];
  const keep = <T extends Disposable>(m: T): T => {
    pool.push(m);
    return m;
  };

  try {
    const pitch = SPEC.gridPitchMm;
    const cell = pitch - SPEC.binGapMm; // 41.5
    const R = SPEC.binCornerRadiusMm; // 3.75
    const outerW = p.gridX * pitch - SPEC.binGapMm;
    const outerD = p.gridY * pitch - SPEC.binGapMm;
    const base = SPEC.baseProfile;
    const footTop = base.heightMm; // 4.75
    const floorZ = SPEC.baseHeightMm; // 7
    const wallTop = p.heightUnits * SPEC.heightUnitMm;
    const lip = p.stackingLip && !p.solid;
    const lipH = SPEC.stackingLip.heightMm;
    const topZ = lip ? wallTop + lipH : wallTop;
    const wall = p.wallMm;
    const eps = GEOMETRY.epsilon;

    /** Rounded-rect slice of the outline inset by `inset`, at height z, as 3D points. */
    const outline = (inset: number) =>
      roundedRect(
        outerW - 2 * inset,
        outerD - 2 * inset,
        Math.max(R - inset, 0.3),
        q.cornerSegments,
      );
    const slice = (pts: Vec2[], z: number): Vec3[] => pts.map(([x, y]) => [x, y, z]);
    const loft = (a: Vec2[], za: number, b: Vec2[], zb: number): Manifold =>
      keep(M.hull([...slice(a, za), ...slice(b, zb)]));
    const prism = (pts: Vec2[] | CrossSection, z0: number, z1: number): Manifold => {
      const cs = Array.isArray(pts) ? keep(new CS([pts])) : pts;
      return keep(keep(cs.extrude(z1 - z0)).translate([0, 0, z0]));
    };
    const union = (parts: Manifold[]): Manifold | null =>
      parts.length === 0 ? null : parts.length === 1 ? parts[0]! : keep(M.union(parts));

    /* ---------------------------------------------------------------- feet */
    const footSlices: { z: number; inset: number }[] = [
      { z: 0, inset: base.bottomChamferMm + base.topChamferMm },
      { z: base.bottomChamferMm, inset: base.topChamferMm },
      { z: base.bottomChamferMm + base.verticalMm, inset: base.topChamferMm },
      { z: footTop, inset: 0 },
    ];
    const footRect = (inset: number) =>
      roundedRect(cell - 2 * inset, cell - 2 * inset, Math.max(R - inset, 0.3), q.cornerSegments);
    const footParts: Manifold[] = [];
    for (let i = 0; i < footSlices.length - 1; i++) {
      const a = footSlices[i]!;
      const b = footSlices[i + 1]!;
      // The vertical band is a prism; the chamfers are lofts.
      footParts.push(
        a.inset === b.inset
          ? prism(footRect(a.inset), a.z, b.z)
          : loft(footRect(a.inset), a.z, footRect(b.inset), b.z),
      );
    }
    // Run the foot slightly into the bridge so the two fuse.
    footParts.push(prism(footRect(0), footTop - eps, footTop + eps));
    const foot = keep(M.union(footParts));
    const cellCenters: Vec2[] = [];
    for (let iy = 0; iy < p.gridY; iy++) {
      for (let ix = 0; ix < p.gridX; ix++) {
        cellCenters.push([(ix - (p.gridX - 1) / 2) * pitch, (iy - (p.gridY - 1) / 2) * pitch]);
      }
    }
    const feet = cellCenters.map(([x, y]) => keep(foot.translate([x, y, 0])));

    /* ---------------------------------------------------------------- body */
    const block = prism(outline(0), footTop, topZ);
    let body = keep(M.union([block, ...feet]));

    /* -------------------------------------------------------------- cavity */
    const cuts: Manifold[] = [];
    const adds: Manifold[] = [];
    // Top of the compartments: the wall top, or the bottom of the lip's support ramp.
    let pocketTop = wallTop + 1;
    if (lip) {
      const lipProfile = SPEC.stackingLip;
      const land = GEOMETRY.lipTopLandMm;
      const lipInset = lipProfile.topChamferMm + lipProfile.bottomChamferMm; // 2.6
      const pts: { z: number; inset: number }[] = [
        { z: topZ + 1, inset: land },
        { z: topZ - land, inset: land },
        { z: topZ - lipProfile.topChamferMm, inset: lipProfile.topChamferMm },
        {
          z: topZ - lipProfile.topChamferMm - lipProfile.verticalMm,
          inset: lipProfile.topChamferMm,
        },
        { z: wallTop, inset: lipInset },
      ];
      if (wall < lipInset) pts.push({ z: wallTop - (lipInset - wall), inset: wall });
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i]!;
        const b = pts[i + 1]!;
        const ia = a.inset;
        const ib = b.inset;
        cuts.push(
          ia === ib ? prism(outline(ia), b.z, a.z) : loft(outline(ib), b.z, outline(ia), a.z),
        );
      }
      pocketTop = pts[pts.length - 1]!.z;
    }

    if (!p.solid) {
      if (pocketTop - floorZ < 1) {
        throw new BinGeometryError('This bin is too short to have an interior.');
      }
      const innerW = outerW - 2 * wall;
      const innerD = outerD - 2 * wall;
      const nx = p.compartmentsX;
      const ny = p.compartmentsY;
      const t = p.dividerMm;
      const cw = (innerW - (nx - 1) * t) / nx;
      const cd = (innerD - (ny - 1) * t) / ny;
      if (cw < 3 || cd < 3) {
        throw new BinGeometryError(
          'The compartments are too narrow. Use fewer compartments or thinner dividers.',
        );
      }
      const pocketR = Math.max(0.3, Math.min(R - wall, cw / 2, cd / 2));
      const interiorH = pocketTop - floorZ;
      const scoopR = p.scoop * Math.min(interiorH, cd * 0.6, 30);
      const tabTop = Math.min(pocketTop, wallTop);
      const tabEdge = GEOMETRY.labelTabEdgeMm;
      const tabDepth = Math.min(p.labelTabDepthMm, cd * 0.6, tabTop - floorZ - tabEdge - 1);
      const pocketCut = lip ? pocketTop + eps : pocketTop;
      const circle = q.circleSegments;

      for (let iy = 0; iy < ny; iy++) {
        for (let ix = 0; ix < nx; ix++) {
          const x0 = -innerW / 2 + ix * (cw + t);
          const y0 = -innerD / 2 + iy * (cd + t);
          const x1 = x0 + cw;
          const y1 = y0 + cd;
          const cx = (x0 + x1) / 2;
          const cy = (y0 + y1) / 2;
          let pocket = prism(
            roundedRect(cw, cd, pocketR, q.cornerSegments, cx, cy),
            floorZ,
            pocketCut,
          );
          const shape = pocket;

          // Finger scoop: give back a quarter-round fillet along the front wall.
          if (scoopR >= 1) {
            const len = cw + 2;
            const fillBox = keep(
              M.cube([len, scoopR + 1, scoopR + 1]).translate([x0 - 1, y0 - 1, floorZ - 1]),
            );
            const cyl = keep(
              keep(
                keep(M.cylinder(len + 2, scoopR, scoopR, circle, true)).rotate([0, 90, 0]),
              ).translate([cx, y0 + scoopR, floorZ + scoopR]),
            );
            const fill = keep(fillBox.subtract(cyl));
            pocket = keep(pocket.subtract(fill));
          }
          cuts.push(pocket);

          // Label shelf against the back wall, 45° underneath (prints without supports).
          if (p.labelTab !== 'none' && tabDepth >= 4) {
            const tw =
              p.labelTab === 'full' ? cw : Math.min(cw, Math.max(Math.min(20, cw), cw * 0.4), 42);
            const tx0 =
              p.labelTab === 'left' || p.labelTab === 'full'
                ? x0
                : p.labelTab === 'right'
                  ? x1 - tw
                  : cx - tw / 2;
            const tx1 = tx0 + tw;
            const yb = y1 + 0.5;
            const profile: [number, number][] = [
              [yb, tabTop],
              [y1 - tabDepth, tabTop],
              [y1 - tabDepth, tabTop - tabEdge],
              [yb, tabTop - tabEdge - tabDepth - 0.5],
            ];
            const pts: Vec3[] = [];
            for (const x of [tx0 - 0.5, tx1 + 0.5]) {
              for (const [y, z] of profile) pts.push([x, y, z]);
            }
            const tab = keep(M.hull(pts));
            adds.push(keep(tab.intersect(shape)));
          }
        }
      }

      // Lowered dividers: cut the whole interior down to the divider height.
      if (p.dividerDropMm > 0 && nx * ny > 1) {
        const dropBottom = Math.max(floorZ + 1, pocketTop - p.dividerDropMm);
        cuts.push(prism(outline(wall), dropBottom, pocketCut));
      }
    }

    const cutAll = union(cuts);
    if (cutAll) body = keep(body.subtract(cutAll));
    const addAll = union(adds);
    if (addAll) body = keep(body.add(addAll));

    /* --------------------------------------------------------------- holes */
    if (p.magnetHoles || p.screwHoles) {
      const hw = SPEC.hardware;
      const off = hw.holeSpacingMm / 2; // 13 mm from the cell centre
      const positions: Vec2[] = [];
      if (p.holePlacement === 'all') {
        for (const [x, y] of cellCenters) {
          for (const sx of [-1, 1])
            for (const sy of [-1, 1]) positions.push([x + sx * off, y + sy * off]);
        }
      } else {
        const ex = ((p.gridX - 1) / 2) * pitch + off;
        const ey = ((p.gridY - 1) / 2) * pitch + off;
        const seen = new Set<string>();
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            const key = `${sx * ex},${sy * ey}`;
            if (!seen.has(key)) {
              seen.add(key);
              positions.push([sx * ex, sy * ey]);
            }
          }
        }
      }
      const circle = q.circleSegments;
      const md = p.magnetHoleDiameterMm;
      const mz = p.magnetHoleDepthMm;
      const sd = hw.screwHoleDiameterMm;
      const layer = GEOMETRY.bridgeLayerMm;
      const holeParts: Manifold[] = [];
      if (p.magnetHoles) {
        holeParts.push(
          keep(keep(M.cylinder(mz + 0.5, md / 2, md / 2, circle)).translate([0, 0, -0.5])),
        );
      }
      if (p.screwHoles) {
        if (p.magnetHoles) {
          const magnetCyl = keep(
            keep(M.cylinder(layer + 1, md / 2, md / 2, circle)).translate([0, 0, mz - 0.5]),
          );
          const slot1 = keep(
            keep(M.cube([md, sd, layer + eps], false)).translate([-md / 2, -sd / 2, mz - eps]),
          );
          holeParts.push(keep(slot1.intersect(magnetCyl)));
          holeParts.push(
            keep(
              keep(M.cube([sd, sd, layer + eps])).translate([-sd / 2, -sd / 2, mz + layer - eps]),
            ),
          );
          const z0 = mz + 2 * layer - eps;
          holeParts.push(
            keep(
              keep(M.cylinder(GEOMETRY.screwDepthMm - z0, sd / 2, sd / 2, circle)).translate([
                0,
                0,
                z0,
              ]),
            ),
          );
        } else {
          holeParts.push(
            keep(
              keep(M.cylinder(GEOMETRY.screwDepthMm + 0.5, sd / 2, sd / 2, circle)).translate([
                0, 0, -0.5,
              ]),
            ),
          );
        }
      }
      const hole = keep(M.union(holeParts));
      const holes = keep(M.union(positions.map(([x, y]) => keep(hole.translate([x, y, 0])))));
      body = keep(body.subtract(holes));
    }

    const status = body.status();
    if (status !== 'NoError') {
      throw new BinGeometryError(`The bin geometry could not be built (${status}).`);
    }
    if (body.isEmpty()) throw new BinGeometryError('The bin geometry is empty.');

    const printMesh = body.getMesh();
    const print: MeshData = {
      positions: positionsOf(printMesh.vertProperties, printMesh.numProp),
      indices: new Uint32Array(printMesh.triVerts),
    };
    const shaded = keep(body.calculateNormals(40));
    const previewMesh = shaded.getMesh();
    const preview = splitProps(
      previewMesh.vertProperties,
      previewMesh.numProp,
      previewMesh.triVerts,
    );
    const bb = body.boundingBox();
    return {
      print,
      preview,
      volumeMm3: body.volume(),
      triangleCount: body.numTri(),
      bounds: { min: [...bb.min] as Vec3, max: [...bb.max] as Vec3 },
    };
  } finally {
    for (const m of pool) {
      try {
        m.delete();
      } catch {
        // Already released.
      }
    }
  }
}

function positionsOf(props: Float32Array, numProp: number): Float32Array {
  if (numProp === 3) return new Float32Array(props);
  const n = props.length / numProp;
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    out[i * 3] = props[i * numProp]!;
    out[i * 3 + 1] = props[i * numProp + 1]!;
    out[i * 3 + 2] = props[i * numProp + 2]!;
  }
  return out;
}

function splitProps(props: Float32Array, numProp: number, tris: Uint32Array): MeshData {
  const n = props.length / numProp;
  const positions = new Float32Array(n * 3);
  const normals = numProp >= 6 ? new Float32Array(n * 3) : undefined;
  for (let i = 0; i < n; i++) {
    positions[i * 3] = props[i * numProp]!;
    positions[i * 3 + 1] = props[i * numProp + 1]!;
    positions[i * 3 + 2] = props[i * numProp + 2]!;
    if (normals) {
      normals[i * 3] = props[i * numProp + 3]!;
      normals[i * 3 + 1] = props[i * numProp + 4]!;
      normals[i * 3 + 2] = props[i * numProp + 5]!;
    }
  }
  return { positions, indices: new Uint32Array(tris), normals };
}
