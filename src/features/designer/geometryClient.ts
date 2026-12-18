/**
 * Main-thread client for the geometry worker. Requests for the same
 * parameters share one result, and recent results are cached so switching
 * back and forth between settings is instant.
 */
import type { BinGeometry } from '@/lib/bin-generator/generate';
import { binParamsKey, sanitizeBinParams, type BinParams } from '@/lib/bin-generator/params';
import type { GeometryRequest, GeometryResponse } from '@/features/designer/geometryProtocol';

export interface GeometryResult {
  geometry: BinGeometry;
  ms: number;
}

const CACHE_SIZE = 12;

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, { resolve(r: GeometryResult): void; reject(e: Error): void }>();
const inflight = new Map<string, Promise<GeometryResult>>();
const cache = new Map<string, GeometryResult>();

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('./geometry.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<GeometryResponse>) => {
    const msg = e.data;
    const entry = waiting.get(msg.id);
    if (!entry) return;
    waiting.delete(msg.id);
    if (msg.ok) entry.resolve({ geometry: msg.geometry, ms: msg.ms });
    else entry.reject(new Error(msg.error));
  };
  w.onerror = (e) => {
    // A crashed worker fails everything that was waiting; the next request starts a new one.
    const err = new Error(e.message || 'The 3D engine stopped unexpectedly.');
    for (const entry of waiting.values()) entry.reject(err);
    waiting.clear();
    w.terminate();
    if (worker === w) worker = null;
  };
  worker = w;
  return w;
}

/** Build the geometry for a bin (in a worker). */
export function buildGeometry(input: BinParams): Promise<GeometryResult> {
  const params = sanitizeBinParams(input);
  const key = binParamsKey(params);
  const hit = cache.get(key);
  if (hit) {
    // Refresh LRU position.
    cache.delete(key);
    cache.set(key, hit);
    return Promise.resolve(hit);
  }
  const running = inflight.get(key);
  if (running) return running;

  const id = nextId++;
  const promise = new Promise<GeometryResult>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    const req: GeometryRequest = { id, params };
    try {
      getWorker().postMessage(req);
    } catch (e) {
      waiting.delete(id);
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  })
    .then((r) => {
      cache.set(key, r);
      while (cache.size > CACHE_SIZE) {
        const oldest = cache.keys().next().value;
        if (oldest === undefined) break;
        cache.delete(oldest);
      }
      return r;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}
