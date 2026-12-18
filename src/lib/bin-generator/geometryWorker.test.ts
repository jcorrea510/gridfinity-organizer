// @vitest-environment node
/**
 * The designer's geometry worker (src/features/designer/geometry.worker.ts):
 * engine loading and retry, error kinds, and transferring each buffer once.
 */
import type * as ManifoldModule from 'manifold-3d';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { GeometryRequest, GeometryResponse } from '@/features/designer/geometryProtocol';
import { DEFAULT_BIN_PARAMS } from '@/lib/bin-generator/params';

const loads = vi.hoisted(() => ({ fail: 1, calls: 0 }));

vi.mock('manifold-3d', async (importActual) => {
  const actual = await importActual<typeof ManifoldModule>();
  return {
    ...actual,
    // The first load fails like a dropped connection; later ones load for real.
    default: () => {
      loads.calls++;
      if (loads.fail-- > 0) return Promise.reject(new Error('Failed to fetch'));
      return actual.default();
    },
  };
});

interface Posted {
  message: GeometryResponse;
  transfer: Transferable[];
}

const posted: Posted[] = [];
const scope: {
  onmessage: ((e: MessageEvent<GeometryRequest>) => Promise<void>) | null;
  postMessage(message: GeometryResponse, transfer?: Transferable[]): void;
} = {
  onmessage: null,
  postMessage(message, transfer = []) {
    posted.push({ message, transfer });
  },
};

beforeAll(async () => {
  vi.stubGlobal('self', scope);
  await import('@/features/designer/geometry.worker');
});

async function send(params: GeometryRequest['params'], id: number): Promise<Posted> {
  await scope.onmessage!({ data: { id, params } } as MessageEvent<GeometryRequest>);
  return posted.at(-1)!;
}

describe('geometry worker', () => {
  it('reports a failed engine load, then loads it again on the next request', async () => {
    const first = await send({ ...DEFAULT_BIN_PARAMS, quality: 'draft' }, 1);
    expect(first.message).toMatchObject({ id: 1, ok: false, kind: 'engine' });
    expect(first.message.ok || first.message.error).toContain('could not be loaded');

    const second = await send({ ...DEFAULT_BIN_PARAMS, quality: 'draft' }, 2);
    expect(second.message).toMatchObject({ id: 2, ok: true });
    expect(loads.calls).toBe(2);
  });

  it('transfers every result buffer exactly once', async () => {
    const { message, transfer } = await send({ ...DEFAULT_BIN_PARAMS, quality: 'draft' }, 3);
    if (!message.ok) throw new Error(message.error);
    const g = message.geometry;
    const buffers = [
      g.print.positions.buffer,
      g.print.indices.buffer,
      g.preview.positions.buffer,
      g.preview.indices.buffer,
      g.preview.normals!.buffer,
    ];
    expect(new Set(buffers).size).toBe(5);
    expect(new Set(transfer)).toEqual(new Set(buffers));
    expect(transfer).toHaveLength(5);
    // Transferable as a whole: structuredClone throws on a duplicated or shared buffer.
    expect(() => structuredClone(message, { transfer })).not.toThrow();
    expect(loads.calls).toBe(2); // the loaded engine is reused
  });

  it('tells parameter problems apart from engine trouble', async () => {
    const { message } = await send(
      { ...DEFAULT_BIN_PARAMS, gridX: 1, compartmentsX: 12, dividerMm: 4 },
      4,
    );
    expect(message).toMatchObject({ id: 4, ok: false, kind: 'geometry' });
    expect(message.ok || message.error).toMatch(/too narrow/);
  });
});
