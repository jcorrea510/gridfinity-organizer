import type { BinGeometry } from '@/lib/bin-generator/generate';
import type { BinParams } from '@/lib/bin-generator/params';

export interface GeometryRequest {
  id: number;
  params: BinParams;
}

export type GeometryResponse =
  | { id: number; ok: true; geometry: BinGeometry; ms: number }
  | { id: number; ok: false; error: string };
