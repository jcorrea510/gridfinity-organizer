/**
 * Main-thread client for the geometry worker. Requests for the same
 * parameters share one result, and recent results are cached so switching
 * back and forth between settings is instant.
 */
import type { BinGeometry, MeshData } from '@/lib/bin-generator/generate';
import { binParamsKey, sanitizeBinParams, type BinParams } from '@/lib/bin-generator/params';
import type {
  GeometryErrorKind,
  GeometryRequest,
  GeometryResponse,
} from '@/features/designer/geometryProtocol';

export interface GeometryResult {
  geometry: BinGeometry;
  ms: number;
}

/** A failed build. `kind` tells bad parameters (`geometry`) from engine trouble (`engine`). */
export class GeometryBuildError extends Error {
  readonly kind: GeometryErrorKind;
  constructor(message: string, kind: GeometryErrorKind) {
    super(message);
    this.name = 'GeometryBuildError';
    this.kind = kind;
  }
}

/** Most results kept, and most memory they may hold together (large fine bins run to 80 MB). */
const CACHE_ENTRIES = 12;
const CACHE_BYTES = 192 * 1024 * 1024;

interface Pending {
  worker: Worker;
  resolve(r: GeometryResult): void;
  reject(e: Error): void;
}

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, Pending>();
const inflight = new Map<string, Promise<GeometryResult>>();
const cache = new Map<string, { result: GeometryResult; bytes: number }>();
let cachedBytes = 0;

function meshBytes(m: MeshData): number {
  return m.positions.byteLength + m.indices.byteLength + (m.normals?.byteLength ?? 0);
}

/** True when a cached result's buffers were moved elsewhere (transferred) and are now empty. */
function detached(r: GeometryResult): boolean {
  return r.geometry.print.indices.length === 0 || r.geometry.preview.indices.length === 0;
}

function evict(key: string): void {
  const entry = cache.get(key);
  if (!entry) return;
  cache.delete(key);
  cachedBytes -= entry.bytes;
}

function remember(key: string, result: GeometryResult): void {
  const bytes = meshBytes(result.geometry.print) + meshBytes(result.geometry.preview);
  if (bytes > CACHE_BYTES) return;
  evict(key);
  cache.set(key, { result, bytes });
  cachedBytes += bytes;
  for (const oldest of cache.keys()) {
    if (cache.size <= CACHE_ENTRIES && cachedBytes <= CACHE_BYTES) break;
    evict(oldest);
  }
}

/** Fail everything sent to `w` and retire it; the next request starts a new worker. */
function retire(w: Worker, err: Error): void {
  for (const [id, entry] of waiting) {
    if (entry.worker !== w) continue;
    waiting.delete(id);
    entry.reject(err);
  }
  w.terminate();
  if (worker === w) worker = null;
}

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('./geometry.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<GeometryResponse>) => {
    const msg = e.data;
    const entry = waiting.get(msg.id);
    if (!entry) return;
    waiting.delete(msg.id);
    if (msg.ok) entry.resolve({ geometry: msg.geometry, ms: msg.ms });
    else entry.reject(new GeometryBuildError(msg.error, msg.kind));
  };
  w.onmessageerror = () => {
    // A reply that could not be read: its request is unknown, so start over.
    retire(w, new GeometryBuildError('The 3D engine sent an unreadable result.', 'engine'));
  };
  w.onerror = (e) => {
    e.preventDefault();
    retire(w, new GeometryBuildError(e.message || 'The 3D engine stopped unexpectedly.', 'engine'));
  };
  worker = w;
  return w;
}

/** Build the geometry for a bin (in a worker). */
export function buildGeometry(input: BinParams): Promise<GeometryResult> {
  const params = sanitizeBinParams(input);
  const key = binParamsKey(params);
  const hit = cache.get(key);
  if (hit && !detached(hit.result)) {
    // Refresh the LRU position.
    cache.delete(key);
    cache.set(key, hit);
    return Promise.resolve(hit.result);
  }
  if (hit) evict(key);
  const running = inflight.get(key);
  if (running) return running;

  const id = nextId++;
  const promise = new Promise<GeometryResult>((resolve, reject) => {
    try {
      const w = getWorker();
      waiting.set(id, { worker: w, resolve, reject });
      const req: GeometryRequest = { id, params };
      w.postMessage(req);
    } catch (e) {
      waiting.delete(id);
      reject(
        new GeometryBuildError(
          `The 3D engine could not start (${e instanceof Error ? e.message : String(e)}).`,
          'engine',
        ),
      );
    }
  })
    .then((r) => {
      remember(key, r);
      return r;
    })
    .finally(() => {
      if (inflight.get(key) === promise) inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}
