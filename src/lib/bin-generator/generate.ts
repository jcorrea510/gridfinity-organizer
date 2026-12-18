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
 *  - Walls run to 7·h mm. The optional stacking lip adds 4.4 mm with the spec
 *    0.7 / 1.8 / 1.9 mm profile, so the feet of a bin stacked on top seat on
 *    its 45° faces exactly as they do in a baseplate. Below the lip's inner
 *    edge a 1.2 mm vertical land and a 45° ramp back to the wall keep it
 *    printable without supports (Gridfinity Rebuilt `STACKING_LIP`).
 *  - The floor of every compartment is the top of the 7 mm base (2.25 mm of
 *    solid bridge over the 4.75 mm feet).
 *  - Magnet pockets (6.5 × 2.4 mm) and M3 screw holes (3 × 6 mm) open on the
 *    underside, 13 mm from each cell centre on both axes. With both, two
 *    0.2 mm "sacrificial bridge" layers make the screw hole print cleanly above
 *    the magnet pocket.
 *  - Label shelves sit on a 45° support and dividers run down to the floor, so
 *    nothing needs supports.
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

/**
 * Largest distance a hole's facets may stray from the true circle (mm). Small
 * holes need far fewer facets than the scoop for the same accuracy, and a
 * 20×20 bin has 1600 of them.
 */
const HOLE_TOLERANCE_MM: Record<MeshQuality, number> = { draft: 0.05, normal: 0.02, fine: 0.008 };

/** Facets for a hole of radius `r`: a multiple of 4 within the quality's chord tolerance. */
export function holeSegments(r: number, quality: MeshQuality): number {
  const tol = HOLE_TOLERANCE_MM[quality];
  const n = Math.PI / Math.acos(Math.max(-1, 1 - tol / r));
  return Math.min(QUALITY[quality].circleSegments, Math.max(12, Math.ceil(n / 4) * 4));
}

/**
 * Radius to give an n-sided polygon so that its flats (not its corners) sit
 * on radius `r`: a faceted hole is then never smaller than the nominal size.
 */
export function polyholeRadius(r: number, segments: number): number {
  return r / Math.cos(Math.PI / segments);
}

/** Geometry constants that are not part of the specification. */
export const GEOMETRY = {
  /**
   * Vertical land under the stacking lip's inner edge before the 45° ramp back
   * to the wall, so the edge is not a knife (Gridfinity Rebuilt
   * `STACKING_LIP_SUPPORT_HEIGHT`, mm).
   */
  lipSupportHeightMm: 1.2,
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
    /**
     * Copies of solids, placed so that no two touch, joined by concatenating
     * their meshes: the same as a union of disjoint parts, without a boolean.
     * Each distinct solid is meshed once however many copies it has.
     */
    const compose = (copies: readonly { solid: Manifold; at: Vec2 }[]): Manifold | null => {
      if (copies.length === 0) return null;
      if (copies.length === 1) {
        const { solid, at } = copies[0]!;
        return keep(solid.translate([at[0], at[1], 0]));
      }
      const meshes = new Map<Manifold, ReturnType<Manifold['getMesh']>>();
      let numVert = 0;
      let numIndex = 0;
      for (const { solid } of copies) {
        let mesh = meshes.get(solid);
        if (!mesh) {
          mesh = solid.getMesh();
          meshes.set(solid, mesh);
        }
        numVert += mesh.numVert;
        numIndex += mesh.triVerts.length;
      }
      const verts = new Float32Array(numVert * 3);
      const tris = new Uint32Array(numIndex);
      let v0 = 0;
      let i0 = 0;
      for (const { solid, at } of copies) {
        const { numProp, numVert: n, vertProperties: props, triVerts } = meshes.get(solid)!;
        for (let i = 0; i < n; i++) {
          verts[(v0 + i) * 3] = props[i * numProp]! + at[0];
          verts[(v0 + i) * 3 + 1] = props[i * numProp + 1]! + at[1];
          verts[(v0 + i) * 3 + 2] = props[i * numProp + 2]!;
        }
        for (let i = 0; i < triVerts.length; i++) tris[i0 + i] = triVerts[i]! + v0;
        v0 += n;
        i0 += triVerts.length;
      }
      const mesh = new wasm.Mesh({ numProp: 3, vertProperties: verts, triVerts: tris });
      return keep(new M(mesh.merge()));
    };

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
    // The pieces share faces with each other and with the bridge above; the
    // kernel's booleans fuse exactly coincident faces, so no overlap is needed.
    const foot = keep(M.union(footParts));
    const cellCenters: Vec2[] = [];
    for (let iy = 0; iy < p.gridY; iy++) {
      for (let ix = 0; ix < p.gridX; ix++) {
        cellCenters.push([(ix - (p.gridX - 1) / 2) * pitch, (iy - (p.gridY - 1) / 2) * pitch]);
      }
    }

    /* --------------------------------------------------------------- holes */
    const hole = holeShape(wasm, p, keep);
    const holeOffset = SPEC.hardware.holeSpacingMm / 2; // 13 mm from the cell centre
    const cellHoles: Vec2[] = [];
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) cellHoles.push([sx * holeOffset, sy * holeOffset]);
    const holePositions: Vec2[] = !hole
      ? []
      : p.holePlacement === 'all'
        ? cellCenters.flatMap(([x, y]) => cellHoles.map(([hx, hy]): Vec2 => [x + hx, y + hy]))
        : cellHoles.map(([hx, hy]): Vec2 => [
            hx + Math.sign(hx) * ((p.gridX - 1) / 2) * pitch,
            hy + Math.sign(hy) * ((p.gridY - 1) / 2) * pitch,
          ]);
    // At least 16 mm apart and at most 8.5 mm across: the holes never touch.
    const holes = hole ? compose(holePositions.map((at) => ({ solid: hole, at }))) : null;
    const feet = cellCenters.map(([x, y]) => keep(foot.translate([x, y, 0])));

    /* ---------------------------------------------------------------- body */
    const block = prism(outline(0), footTop, topZ);
    let body = keep(M.union([block, ...feet]));

    /* -------------------------------------------------------------- cavity */
    const cuts: Manifold[] = [];
    // Top of the compartments: the wall top, or the bottom of the lip's support ramp.
    let pocketTop = wallTop + 1;
    if (lip) {
      const lipProfile = SPEC.stackingLip;
      const lipDepth = lipProfile.topChamferMm + lipProfile.bottomChamferMm; // 2.6
      const top = lipProfile.topChamferMm;
      // The cavity left by the lip, from the top down: the 1.9 mm 45° chamfer
      // (continued above the bin so it meets the outer wall exactly at the
      // top edge), the 1.8 mm vertical, the 0.7 mm 45° chamfer to the inner
      // edge 2.6 mm in from the outside.
      const pts: { z: number; inset: number }[] = [
        { z: topZ + 1, inset: -1 },
        { z: topZ - top, inset: top },
        { z: topZ - top - lipProfile.verticalMm, inset: top },
        { z: wallTop, inset: lipDepth },
      ];
      if (wall < lipDepth) {
        // Support under the lip: a vertical land, then 45° back to the wall.
        const land = wallTop - GEOMETRY.lipSupportHeightMm;
        pts.push({ z: land, inset: lipDepth });
        pts.push({ z: land - (lipDepth - wall), inset: wall });
      }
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

    let pocketSolid: Manifold | null = null;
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
      const tabEdge = GEOMETRY.labelTabEdgeMm;
      const circle = q.circleSegments;
      const drop = p.dividerDropMm > 0 && nx * ny > 1;
      const dropBottom = drop ? Math.max(floorZ + 1, pocketTop - p.dividerDropMm) : pocketTop;

      /**
       * One compartment's cut, centred on the origin: the pocket less the
       * scoop fillet and the label shelf, which are left standing. All
       * compartments are the same size, so this is built once per shelf
       * height and copied. `kept` is the shelf's part above lowered dividers.
       */
      const compartment = (tabTop: number) => {
        const x0 = -cw / 2;
        const y0 = -cd / 2;
        const x1 = cw / 2;
        const y1 = cd / 2;
        const box = prism(roundedRect(cw, cd, pocketR, q.cornerSegments), floorZ, pocketTop);
        let pocket = box;
        let kept: Manifold | null = null;

        // Finger scoop: give back a quarter-round fillet along the front wall.
        if (scoopR >= 1) {
          const len = cw + 2;
          const fillBox = keep(
            keep(M.cube([len, scoopR + 1, scoopR + 1])).translate([x0 - 1, y0 - 1, floorZ - 1]),
          );
          const cyl = keep(
            keep(
              keep(M.cylinder(len + 2, scoopR, scoopR, circle, true)).rotate([0, 90, 0]),
            ).translate([0, y0 + scoopR, floorZ + scoopR]),
          );
          pocket = keep(pocket.subtract(keep(fillBox.subtract(cyl))));
        }

        // Label shelf against the back wall (or the divider behind), with a 45°
        // support underneath so it prints without supports.
        const tabDepth = Math.min(p.labelTabDepthMm, cd * 0.6, tabTop - floorZ - tabEdge - 1);
        if (p.labelTab !== 'none' && tabDepth >= 4) {
          const tw =
            p.labelTab === 'full' ? cw : Math.min(cw, Math.max(Math.min(20, cw), cw * 0.4), 42);
          const tx0 =
            p.labelTab === 'left' || p.labelTab === 'full'
              ? x0
              : p.labelTab === 'right'
                ? x1 - tw
                : -tw / 2;
          const tx1 = tx0 + tw;
          const yb = y1 + 0.5;
          const profile: [number, number][] = [
            [yb, tabTop],
            [y1 - tabDepth, tabTop],
            [y1 - tabDepth, tabTop - tabEdge],
            [yb, tabTop - tabEdge - tabDepth - 0.5],
          ];
          const pts: Vec3[] = [];
          // Run past the compartment's side walls (not past a free end) so it fuses with them.
          for (const x of [tx0 - (tx0 <= x0 ? 0.5 : 0), tx1 + (tx1 >= x1 ? 0.5 : 0)]) {
            for (const [y, z] of profile) pts.push([x, y, z]);
          }
          const tab = keep(M.hull(pts));
          pocket = keep(pocket.subtract(tab));
          if (drop && tabTop > dropBottom) kept = keep(tab.intersect(box));
        }
        return { pocket, kept };
      };

      const templates = new Map<number, ReturnType<typeof compartment>>();
      const copies: { solid: Manifold; at: Vec2 }[] = [];
      const keepAboveDrop: Manifold[] = [];
      for (let iy = 0; iy < ny; iy++) {
        // A shelf is level with the top of the wall it hangs on, so shelves on
        // lowered dividers are lowered with them.
        const tabTop = Math.min(pocketTop, wallTop, iy === ny - 1 ? pocketTop : dropBottom);
        let tpl = templates.get(tabTop);
        if (!tpl) {
          tpl = compartment(tabTop);
          templates.set(tabTop, tpl);
        }
        for (let ix = 0; ix < nx; ix++) {
          const at: Vec2 = [
            -innerW / 2 + ix * (cw + t) + cw / 2,
            -innerD / 2 + iy * (cd + t) + cd / 2,
          ];
          copies.push({ solid: tpl.pocket, at });
          if (tpl.kept) keepAboveDrop.push(keep(tpl.kept.translate([at[0], at[1], 0])));
        }
      }
      // Dividers stand between the pockets, so they never touch.
      pocketSolid = compose(copies);

      // Lowered dividers: cut the whole interior down to the divider height,
      // except the shelves on the back wall, which keep their full height.
      if (drop) {
        const lowered = prism(outline(wall), dropBottom, pocketTop);
        const kept = union(keepAboveDrop);
        cuts.push(kept ? keep(lowered.subtract(kept)) : lowered);
      }
    }

    if (pocketSolid) body = keep(body.subtract(pocketSolid));
    const cutAll = union(cuts);
    if (cutAll) body = keep(body.subtract(cutAll));

    if (holes) body = keep(body.subtract(holes));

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

/**
 * One magnet / screw hole, centred on the origin, opening at z = 0. Returns
 * null when the bin has neither.
 */
function holeShape(
  wasm: ManifoldToplevel,
  p: BinParams,
  keep: <T extends Disposable>(m: T) => T,
): Manifold | null {
  if (!p.magnetHoles && !p.screwHoles) return null;
  const { Manifold: M } = wasm;
  const eps = GEOMETRY.epsilon;
  const md = p.magnetHoleDiameterMm;
  const mz = p.magnetHoleDepthMm;
  const sd = SPEC.hardware.screwHoleDiameterMm;
  const layer = GEOMETRY.bridgeLayerMm;
  const magnetSegs = holeSegments(md / 2, p.quality);
  const screwSegs = holeSegments(sd / 2, p.quality);
  // Faceted so the flats sit on the nominal radius: a magnet always fits.
  const mr = polyholeRadius(md / 2, magnetSegs);
  const sr = polyholeRadius(sd / 2, screwSegs);
  const cylinder = (z0: number, z1: number, r: number, segs: number) =>
    keep(keep(M.cylinder(z1 - z0, r, r, segs)).translate([0, 0, z0]));
  const box = (w: number, d: number, z0: number, z1: number) =>
    keep(keep(M.cube([w, d, z1 - z0], true)).translate([0, 0, (z0 + z1) / 2]));
  const parts: Manifold[] = [];
  if (p.magnetHoles) parts.push(cylinder(-0.5, mz, mr, magnetSegs));
  if (p.screwHoles) {
    if (p.magnetHoles) {
      // Sacrificial bridges: the first layer over the pocket is bridged across
      // with a slot as wide as the screw left open, the second layer bridges
      // that slot leaving a square, so every layer has something to bridge onto.
      const slot = box(2 * mr, 2 * sr, mz - eps, mz + layer);
      parts.push(keep(slot.intersect(cylinder(mz - 1, mz + layer + 1, mr, magnetSegs))));
      parts.push(box(2 * sr, 2 * sr, mz + layer - eps, mz + 2 * layer));
      parts.push(cylinder(mz + 2 * layer - eps, GEOMETRY.screwDepthMm, sr, screwSegs));
    } else {
      parts.push(cylinder(-0.5, GEOMETRY.screwDepthMm, sr, screwSegs));
    }
  }
  return parts.length === 1 ? parts[0]! : keep(M.union(parts));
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
