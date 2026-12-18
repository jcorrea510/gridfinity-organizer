/**
 * Bin geometry worker: runs the Manifold CSG kernel off the main thread so the
 * page stays responsive while a bin is rebuilt.
 */
import Module, { type ManifoldToplevel } from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { BinGeometryError, generateBin } from '@/lib/bin-generator/generate';
import type { GeometryRequest, GeometryResponse } from '@/features/designer/geometryProtocol';

interface WorkerScope {
  onmessage: ((e: MessageEvent<GeometryRequest>) => void) | null;
  postMessage(message: GeometryResponse, transfer?: Transferable[]): void;
}

const ctx = self as unknown as WorkerScope;

/** The WASM module could not be fetched or instantiated. */
class EngineLoadError extends Error {}

let ready: Promise<ManifoldToplevel> | null = null;

function load(): Promise<ManifoldToplevel> {
  ready ??= Module({ locateFile: () => wasmUrl })
    .then((wasm) => {
      wasm.setup();
      return wasm;
    })
    .catch((err: unknown) => {
      // Forget the failed attempt so the next request loads it again (for
      // example once the connection is back).
      ready = null;
      throw new EngineLoadError(err instanceof Error ? err.message : String(err));
    });
  return ready;
}

/** The ArrayBuffers behind a result, each listed once, to move instead of copy. */
function transferables(...arrays: (ArrayBufferView | undefined)[]): Transferable[] {
  const buffers = new Set<ArrayBuffer>();
  for (const a of arrays) if (a && a.buffer instanceof ArrayBuffer) buffers.add(a.buffer);
  return [...buffers];
}

function failure(id: number, err: unknown): GeometryResponse {
  if (err instanceof BinGeometryError) {
    return { id, ok: false, kind: 'geometry', error: err.message };
  }
  if (err instanceof EngineLoadError) {
    return {
      id,
      ok: false,
      kind: 'engine',
      error: `The 3D engine could not be loaded (${err.message}). Check your connection and try again.`,
    };
  }
  // A trap inside the kernel (out of memory, an internal assertion) can leave
  // its heap unusable: start from a fresh instance next time.
  if (err instanceof WebAssembly.RuntimeError || err instanceof RangeError) ready = null;
  const detail = err instanceof Error ? err.message : String(err);
  return { id, ok: false, kind: 'engine', error: `The bin could not be built (${detail}).` };
}

ctx.onmessage = async (e: MessageEvent<GeometryRequest>) => {
  const { id, params } = e.data;
  let res: GeometryResponse;
  let transfer: Transferable[] = [];
  try {
    const wasm = await load();
    const started = performance.now();
    const g = generateBin(wasm, params);
    res = { id, ok: true, geometry: g, ms: Math.round(performance.now() - started) };
    transfer = transferables(
      g.print.positions,
      g.print.indices,
      g.print.normals,
      g.preview.positions,
      g.preview.indices,
      g.preview.normals,
    );
  } catch (err) {
    res = failure(id, err);
  }
  ctx.postMessage(res, transfer);
};
