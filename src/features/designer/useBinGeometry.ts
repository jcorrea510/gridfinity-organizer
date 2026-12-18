import { useEffect, useState } from 'react';
import { buildGeometry, type GeometryResult } from '@/features/designer/geometryClient';
import { binParamsKey, type BinParams } from '@/lib/bin-generator/params';

export interface BinGeometryState {
  /** The newest finished result (may be for older parameters while rebuilding). */
  result: GeometryResult | null;
  /** True while the current parameters are being built. */
  building: boolean;
  /** Why the current parameters couldn't be built (`result` is then the last good one). */
  error: string | null;
}

interface Settled {
  key: string;
  result: GeometryResult | null;
  error: string | null;
}

/** A readable sentence from whatever the worker threw. */
export function geometryErrorMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message.trim() : typeof e === 'string' ? e.trim() : '';
  if (!raw) return 'Something went wrong while building it.';
  const text = raw.charAt(0).toUpperCase() + raw.slice(1);
  return /[.!?…]$/.test(text) ? text : `${text}.`;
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
          if (cancelled) return;
          // The store hands out a new params object on every edit; when the
          // values (and so the cached result) are unchanged, skip the re-render.
          setSettled((prev) =>
            prev?.key === key && prev.result === result && prev.error === null
              ? prev
              : { key, result, error: null },
          );
        },
        (e: unknown) => {
          if (cancelled) return;
          setSettled((prev) => ({
            key,
            result: prev?.result ?? null,
            error: geometryErrorMessage(e),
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
