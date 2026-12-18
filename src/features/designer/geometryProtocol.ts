import type { BinGeometry } from '@/lib/bin-generator/generate';
import type { BinParams } from '@/lib/bin-generator/params';

export interface GeometryRequest {
  id: number;
  params: BinParams;
}

/**
 * Why a build failed: `geometry` for parameters that cannot make a bin (the
 * message says what to change), `engine` when the 3D engine could not load or
 * stopped (trying again may work).
 */
export type GeometryErrorKind = 'geometry' | 'engine';

export type GeometryResponse =
  | { id: number; ok: true; geometry: BinGeometry; ms: number }
  | { id: number; ok: false; error: string; kind: GeometryErrorKind };
