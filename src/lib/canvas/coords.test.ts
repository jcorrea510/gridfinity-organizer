import { describe, expect, it } from 'vitest';
import {
  binWorldRect,
  CELL_PX,
  fitRect,
  gridToWorld,
  MAX_ZOOM,
  MIN_ZOOM,
  screenToWorld,
  scrollIntoView,
  snapWorldDelta,
  WORLD_PX_PER_MM,
  worldToCell,
  worldToScreen,
  zoomAt,
} from '@/lib/canvas/coords';

describe('coordinate conversion', () => {
  it('derives world space from millimetres', () => {
    expect(CELL_PX).toBe(42 * WORLD_PX_PER_MM);
    expect(gridToWorld(2)).toBe(2 * CELL_PX);
  });

  it('draws bins at their physical size with clearance', () => {
    const r = binWorldRect({ x: 1, y: 2, w: 2, d: 1 });
    expect(r.left).toBeCloseTo((42 + 0.25) * WORLD_PX_PER_MM);
    expect(r.top).toBeCloseTo((84 + 0.25) * WORLD_PX_PER_MM);
    expect(r.width).toBeCloseTo(83.5 * WORLD_PX_PER_MM);
    expect(r.height).toBeCloseTo(41.5 * WORLD_PX_PER_MM);
  });

  it('round-trips between world and screen', () => {
    const vp = { x: 30, y: -12, zoom: 1.75 };
    const p = { x: 123.4, y: 56.7 };
    const back = screenToWorld(worldToScreen(p, vp), vp);
    expect(back.x).toBeCloseTo(p.x);
    expect(back.y).toBeCloseTo(p.y);
  });
});

describe('grid snapping', () => {
  it('maps world points to cells', () => {
    expect(worldToCell({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(worldToCell({ x: CELL_PX - 0.01, y: CELL_PX })).toEqual({ x: 0, y: 1 });
    expect(worldToCell({ x: -1, y: -1 })).toEqual({ x: -1, y: -1 });
  });

  it('snaps drag deltas to the nearest whole cell', () => {
    expect(snapWorldDelta(0)).toBe(0);
    expect(snapWorldDelta(CELL_PX * 0.49)).toBe(0);
    expect(snapWorldDelta(CELL_PX * 0.51)).toBe(1);
    expect(snapWorldDelta(-CELL_PX * 1.6)).toBe(-2);
    expect(Object.is(snapWorldDelta(-CELL_PX * 0.2), -0)).toBe(false);
  });
});

describe('zoom & fit', () => {
  it('zooms around an anchor point', () => {
    const vp = { x: 0, y: 0, zoom: 1 };
    const anchor = { x: 200, y: 100 };
    const before = screenToWorld(anchor, vp);
    const next = zoomAt(vp, anchor, 2);
    expect(next.zoom).toBe(2);
    const after = screenToWorld(anchor, next);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('clamps zoom', () => {
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, { x: 0, y: 0 }, 1000).zoom).toBe(MAX_ZOOM);
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, { x: 0, y: 0 }, 0.0001).zoom).toBe(MIN_ZOOM);
  });

  it('fits and centres a rect', () => {
    const vp = fitRect(
      { left: 0, top: 0, width: 400, height: 200 },
      { width: 1000, height: 600 },
      50,
      10,
    );
    expect(vp.zoom).toBeCloseTo(2.25);
    // centred horizontally
    expect(vp.x + (400 * vp.zoom) / 2).toBeCloseTo(500);
    expect(vp.y + (200 * vp.zoom) / 2).toBeCloseTo(300);
  });

  it('scrolls the minimum amount to reveal a rect', () => {
    const vp = { x: 0, y: 0, zoom: 1 };
    const size = { width: 500, height: 500 };
    expect(scrollIntoView(vp, { left: 10 + 32, top: 40, width: 10, height: 10 }, size)).toBe(vp);
    const moved = scrollIntoView(vp, { left: 600, top: 40, width: 50, height: 10 }, size);
    expect(moved.x).toBe(500 - 32 - 650);
  });
});
