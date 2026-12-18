import { useEffect, useState } from 'react';
import { buildGeometry, type GeometryResult } from '@/features/designer/geometryClient';
import { binParamsKey, type BinParams } from '@/lib/bin-generator/params';

export interface BinGeometryState {
  /** The newest finished result (may be for older parameters while rebuilding). */
  result: GeometryResult | null;
  /** True while the current parameters are being built. */
  building: boolean;
  error: string | null;
}

interface Settled {
  key: string;
  result: GeometryResult | null;
  error: string | null;
}

/**
 * Live geometry for the given parameters. Rapid changes (holding a stepper,
 * typing) are coalesced, and results for parameters that are no longer
 * current are ignored. The previous mesh stays on screen while rebuilding.
 */
export function useBinGeometry(params: BinParams, debounceMs = 90): BinGeometryState {
  const key = binParamsKey(params);
  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      buildGeometry(params).then(
        (result) => {
          if (!cancelled) setSettled({ key, result, error: null });
        },
        (e: unknown) => {
          if (cancelled) return;
          setSettled((prev) => ({
            key,
            result: prev?.result ?? null,
            error: e instanceof Error ? e.message : 'Could not build this bin.',
          }));
        },
      );
    }, debounceMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, params, debounceMs]);

  const current = settled?.key === key;
  return {
    result: settled?.result ?? null,
    building: !current,
    error: current ? (settled?.error ?? null) : null,
  };
}
