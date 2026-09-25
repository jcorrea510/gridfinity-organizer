import { describe, expect, it } from 'vitest';
import { createBin, createLayout } from '@/lib/layout/factory';
import { type Box, buildScene, paintOrder, project, rotateRect } from '@/lib/preview/isometric';

const box = (id: string, x0: number, x1: number, y0: number, y1: number): Box => ({
  id,
  x0,
  x1,
  y0,
  y1,
  z0: 0,
  z1: 10,
});

describe('isometric preview', () => {
  it('projects closer points lower on screen', () => {
    expect(project(0, 0, 0)).toEqual({ x: 0, y: 0 });
    expect(project(10, 10, 0).y).toBeGreaterThan(project(0, 0, 0).y);
    expect(project(0, 0, 10).y).toBe(-10);
  });

  it('paints a box behind before one in front, even when a depth sort would fail', () => {
    // B is to the right of A but extends far behind it — a naive x0 + y0 sort draws B first.
    const a = box('a', 0, 1, 0, 1);
    const b = box('b', 1, 2, -5, 10);
    expect(paintOrder([b, a]).map((x) => x.id)).toEqual(['a', 'b']);
    expect(paintOrder([a, b]).map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('orders a row front-to-back correctly', () => {
    const boxes = [box('front', 0, 1, 2, 3), box('back', 0, 1, 0, 1), box('mid', 0, 1, 1, 2)];
    expect(paintOrder(boxes).map((x) => x.id)).toEqual(['back', 'mid', 'front']);
  });

  it('rotates rectangles inside the layout area', () => {
    const r = rotateRect(box('r', 0, 10, 0, 5), 1, 100, 50);
    expect(r).toMatchObject({ x0: 45, x1: 50, y0: 0, y1: 10 });
    const full = rotateRect(box('f', 0, 100, 0, 50), 3, 100, 50);
    expect(full).toMatchObject({ x0: 0, x1: 50, y0: 0, y1: 100 });
    expect(rotateRect(box('s', 1, 2, 3, 4), 4, 10, 10)).toMatchObject({
      x0: 1,
      x1: 2,
      y0: 3,
      y1: 4,
    });
  });

  it('builds a scene with exact physical sizes', () => {
    const layout = createLayout('P', {
      grid: { cols: 3, rows: 2 },
      bins: [createBin({ x: 1, y: 0, w: 2, d: 1, h: 3 })],
    });
    const scene = buildScene(layout, 0);
    expect(scene.plate).toMatchObject({ x1: 126, y1: 84, z1: 5 });
    expect(scene.bins[0]!.box).toMatchObject({
      x0: 42.25,
      x1: 125.75,
      y0: 0.25,
      y1: 41.75,
      z0: 0,
      z1: 25.4,
    });
    expect(scene.bounds.maxX).toBeGreaterThan(scene.bounds.minX);
  });
});
