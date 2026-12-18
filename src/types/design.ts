import type { BinParams } from '@/lib/bin-generator/params';
import type { BinColorId } from '@/types/layout';

/**
 * A saved bin design: generator parameters plus the details shown in the
 * library. Designs are stored in the browser next to the layouts, travel in
 * the export file, and bins placed from a design keep its id in `designId`.
 */
export interface BinDesign {
  id: string;
  name: string;
  notes: string;
  color: BinColorId;
  params: BinParams;
  /** ISO-8601 timestamps. */
  createdAt: string;
  updatedAt: string;
}
