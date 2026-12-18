/**
 * Bin geometry worker: runs the Manifold CSG kernel off the main thread so the
 * page stays responsive while a bin is rebuilt.
 */
import Module, { type ManifoldToplevel } from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { generateBin } from '@/lib/bin-generator/generate';
import type { GeometryRequest, GeometryResponse } from '@/features/designer/geometryProtocol';

interface WorkerScope {
  onmessage: ((e: MessageEvent<GeometryRequest>) => void) | null;
  postMessage(message: GeometryResponse, transfer?: Transferable[]): void;
}

const ctx = self as unknown as WorkerScope;

let ready: Promise<ManifoldToplevel> | null = null;

function load(): Promise<ManifoldToplevel> {
  ready ??= Module({ locateFile: () => wasmUrl }).then((wasm) => {
    wasm.setup();
    return wasm;
  });
  return ready;
}

ctx.onmessage = async (e: MessageEvent<GeometryRequest>) => {
  const { id, params } = e.data;
  try {
    const wasm = await load();
    const started = performance.now();
    const g = generateBin(wasm, params);
    const res: GeometryResponse = {
      id,
      ok: true,
      geometry: g,
      ms: Math.round(performance.now() - started),
    };
    const transfer: Transferable[] = [
      g.print.positions.buffer,
      g.print.indices.buffer,
      g.preview.positions.buffer,
      g.preview.indices.buffer,
    ];
    if (g.preview.normals) transfer.push(g.preview.normals.buffer);
    ctx.postMessage(res, transfer);
  } catch (err) {
    // If the engine failed to load, try loading it again next time.
    if (err instanceof Error && /wasm|instantiate|fetch/i.test(err.message)) ready = null;
    const res: GeometryResponse = {
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    ctx.postMessage(res);
  }
};
