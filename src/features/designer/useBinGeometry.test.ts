import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_BIN_PARAMS, type BinParams } from '@/lib/bin-generator/params';
import type { GeometryResult } from '@/features/designer/geometryClient';
import { geometryErrorMessage, useBinGeometry } from '@/features/designer/useBinGeometry';

const buildGeometry = vi.hoisted(() => vi.fn<(p: BinParams) => Promise<GeometryResult>>());
vi.mock('@/features/designer/geometryClient', () => ({ buildGeometry }));

function fakeResult(p: BinParams): GeometryResult {
  const mesh = { positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) };
  return {
    geometry: {
      print: mesh,
      preview: mesh,
      volumeMm3: p.gridX * 1000,
      triangleCount: p.gridX * 100,
      bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    },
    ms: 5,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  buildGeometry.mockReset();
  buildGeometry.mockImplementation((p) => Promise.resolve(fakeResult(p)));
});
afterEach(() => vi.useRealTimers());

const flush = async (ms = 100) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

describe('useBinGeometry', () => {
  it('coalesces rapid changes into one build and keeps the old mesh while building', async () => {
    const { result, rerender } = renderHook(({ p }) => useBinGeometry(p), {
      initialProps: { p: DEFAULT_BIN_PARAMS },
    });
    expect(result.current).toMatchObject({ result: null, building: true, error: null });
    await flush();
    expect(result.current.building).toBe(false);
    expect(result.current.result?.geometry.triangleCount).toBe(200);
    expect(buildGeometry).toHaveBeenCalledTimes(1);

    for (const gridX of [3, 4, 5]) {
      rerender({ p: { ...DEFAULT_BIN_PARAMS, gridX } });
      await flush(20);
    }
    // Still building the newest; the previous result stays on screen.
    expect(result.current.building).toBe(true);
    expect(result.current.result?.geometry.triangleCount).toBe(200);
    await flush();
    expect(result.current.result?.geometry.triangleCount).toBe(500);
    expect(buildGeometry).toHaveBeenCalledTimes(2);
  });

  it('ignores results for parameters that are no longer current', async () => {
    let resolveSlow: (r: GeometryResult) => void = () => {};
    buildGeometry.mockImplementationOnce(
      (p) =>
        new Promise((resolve) => {
          resolveSlow = () => resolve(fakeResult(p));
        }),
    );
    const { result, rerender } = renderHook(({ p }) => useBinGeometry(p), {
      initialProps: { p: { ...DEFAULT_BIN_PARAMS, gridX: 1 } },
    });
    await flush();
    rerender({ p: { ...DEFAULT_BIN_PARAMS, gridX: 3 } });
    await flush();
    expect(result.current.result?.geometry.triangleCount).toBe(300);
    await act(async () => resolveSlow(fakeResult(DEFAULT_BIN_PARAMS)));
    expect(result.current.result?.geometry.triangleCount).toBe(300);
    expect(result.current.building).toBe(false);
  });

  it('reports an error but keeps the last good mesh', async () => {
    const { result, rerender } = renderHook(({ p }) => useBinGeometry(p), {
      initialProps: { p: DEFAULT_BIN_PARAMS },
    });
    await flush();
    buildGeometry.mockRejectedValueOnce(new Error('walls overlap'));
    rerender({ p: { ...DEFAULT_BIN_PARAMS, compartmentsX: 12 } });
    await flush();
    expect(result.current.error).toBe('Walls overlap.');
    expect(result.current.errorKind).toBe('geometry');
    expect(result.current.building).toBe(false);
    expect(result.current.result?.geometry.triangleCount).toBe(200);
  });

  it('does not rebuild or re-render for an equal params object', async () => {
    // Like the real client, the same parameters give the same (cached) result.
    const cached = fakeResult(DEFAULT_BIN_PARAMS);
    buildGeometry.mockImplementation(() => Promise.resolve(cached));
    let renders = 0;
    const { rerender } = renderHook(
      ({ p }) => {
        renders++;
        return useBinGeometry(p);
      },
      { initialProps: { p: DEFAULT_BIN_PARAMS } },
    );
    await flush();
    const before = renders;
    rerender({ p: { ...DEFAULT_BIN_PARAMS } });
    await flush();
    // One render for the rerender itself; the cached result causes no extra one.
    expect(renders).toBe(before + 1);
  });
});

describe('geometryErrorMessage', () => {
  it('turns worker errors into sentences', () => {
    expect(geometryErrorMessage(new Error('bad wall'))).toBe('Bad wall.');
    expect(geometryErrorMessage(new Error('Too many holes!'))).toBe('Too many holes!');
    expect(geometryErrorMessage('x')).toBe('X.');
    expect(geometryErrorMessage(null)).toBe('Something went wrong while building it.');
  });
});
