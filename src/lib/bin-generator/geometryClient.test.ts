/**
 * The designer's geometry client (src/features/designer/geometryClient.ts)
 * against a fake worker: sharing, caching, failures and restarts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ClientModule from '@/features/designer/geometryClient';
import type { GeometryRequest, GeometryResponse } from '@/features/designer/geometryProtocol';
import type { BinGeometry } from '@/lib/bin-generator/generate';
import { DEFAULT_BIN_PARAMS } from '@/lib/bin-generator/params';

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: MessageEvent<GeometryResponse>) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  onerror: ((e: { message: string; preventDefault(): void }) => void) | null = null;
  posted: GeometryRequest[] = [];
  terminated = false;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(req: GeometryRequest) {
    this.posted.push(req);
  }
  terminate() {
    this.terminated = true;
  }
  reply(res: GeometryResponse) {
    this.onmessage?.({ data: res } as MessageEvent<GeometryResponse>);
  }
  succeed(req: GeometryRequest, triangles = 1) {
    this.reply({ id: req.id, ok: true, geometry: fakeGeometry(triangles), ms: 5 });
  }
  crash(message = '') {
    this.onerror?.({ message, preventDefault() {} });
  }
}

function fakeGeometry(triangles: number): BinGeometry {
  const mesh = () => ({
    positions: new Float32Array(9 * triangles),
    indices: new Uint32Array(3 * triangles),
    normals: new Float32Array(9 * triangles),
  });
  return {
    print: mesh(),
    preview: mesh(),
    volumeMm3: 1,
    triangleCount: triangles,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

type Client = typeof ClientModule;
let client: Client;
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(async () => {
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.resetModules();
  client = await import('@/features/designer/geometryClient');
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const params = (patch: Partial<typeof DEFAULT_BIN_PARAMS> = {}) => ({
  ...DEFAULT_BIN_PARAMS,
  ...patch,
});

describe('geometry client', () => {
  it('shares one build between identical requests, then serves it from the cache', async () => {
    const a = client.buildGeometry(params());
    const b = client.buildGeometry({ ...params(), gridX: 2.2 }); // sanitizes to the same bin
    const w = FakeWorker.all[0]!;
    expect(w.posted).toHaveLength(1);
    w.succeed(w.posted[0]!);
    const [ra, rb] = await Promise.all([a, b]);
    expect(ra).toBe(rb);
    expect(await client.buildGeometry(params())).toBe(ra);
    expect(w.posted).toHaveLength(1);
  });

  it('reports bin errors with their kind and does not cache them', async () => {
    const p = client.buildGeometry(params({ compartmentsX: 12 }));
    const w = FakeWorker.all[0]!;
    w.reply({ id: w.posted[0]!.id, ok: false, kind: 'geometry', error: 'Too narrow.' });
    await expect(p).rejects.toMatchObject({ message: 'Too narrow.', kind: 'geometry' });
    const again = client.buildGeometry(params({ compartmentsX: 12 }));
    expect(w.posted).toHaveLength(2);
    w.succeed(w.posted[1]!);
    await expect(again).resolves.toBeTruthy();
  });

  it('fails waiting builds when the worker crashes and starts a new one next time', async () => {
    const p1 = client.buildGeometry(params({ gridX: 1 }));
    const p2 = client.buildGeometry(params({ gridX: 3 }));
    const first = FakeWorker.all[0]!;
    first.crash();
    await expect(p1).rejects.toMatchObject({ kind: 'engine' });
    await expect(p2).rejects.toBeInstanceOf(client.GeometryBuildError);
    expect(first.terminated).toBe(true);

    const p3 = client.buildGeometry(params({ gridX: 1 }));
    expect(FakeWorker.all).toHaveLength(2);
    const second = FakeWorker.all[1]!;
    // A late message from the dead worker changes nothing.
    first.succeed(first.posted[0]!);
    second.succeed(second.posted[0]!);
    await expect(p3).resolves.toBeTruthy();
  });

  it('only fails the builds that were sent to the crashed worker', async () => {
    const old = client.buildGeometry(params({ gridX: 1 }));
    FakeWorker.all[0]!.onmessageerror?.();
    await expect(old).rejects.toMatchObject({ kind: 'engine' });
    const fresh = client.buildGeometry(params({ gridX: 2 }));
    FakeWorker.all[0]!.crash(); // the retired worker reporting again
    const w = FakeWorker.all[1]!;
    w.succeed(w.posted[0]!);
    await expect(fresh).resolves.toBeTruthy();
  });

  it('rejects instead of hanging when no worker can be started', async () => {
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('blocked');
        }
      },
    );
    await expect(client.buildGeometry(params())).rejects.toMatchObject({ kind: 'engine' });
  });

  it('rebuilds a cached result whose buffers were transferred away', async () => {
    const p = client.buildGeometry(params());
    const w = FakeWorker.all[0]!;
    w.succeed(w.posted[0]!);
    const r = await p;
    // Detach the buffer, as transferring it to another worker would.
    (r.geometry.print.indices.buffer as ArrayBuffer & { transfer(): ArrayBuffer }).transfer();
    expect(r.geometry.print.indices.length).toBe(0);
    const again = client.buildGeometry(params());
    await flush();
    expect(w.posted).toHaveLength(2);
    w.succeed(w.posted[1]!);
    expect((await again) === r).toBe(false);
  });

  it('keeps the cache within its entry budget, dropping the least recently used', async () => {
    const w = () => FakeWorker.all[0]!;
    const results = [];
    for (let i = 1; i <= 13; i++) {
      const p = client.buildGeometry(params({ heightUnits: i + 1 }));
      w().succeed(w().posted.at(-1)!);
      results.push(await p);
    }
    // The first build was evicted; the second is still cached.
    const posted = w().posted.length;
    void client.buildGeometry(params({ heightUnits: 3 }));
    expect(w().posted).toHaveLength(posted);
    void client.buildGeometry(params({ heightUnits: 2 }));
    expect(w().posted).toHaveLength(posted + 1);
  });

  it('does not let a few huge results fill memory', async () => {
    const w = () => FakeWorker.all[0]!;
    // Each result holds 2 × (36 + 12 + 36) bytes per triangle: 1.5 M triangles ≈ 252 MB.
    const p = client.buildGeometry(params({ gridX: 6 }));
    w().succeed(w().posted[0]!, 1_500_000);
    await p;
    void client.buildGeometry(params({ gridX: 6 }));
    expect(w().posted).toHaveLength(2);
  });
});
