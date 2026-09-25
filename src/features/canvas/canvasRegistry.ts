/**
 * The canvas viewport element, registered while the canvas is mounted.
 * Used by interactions that start outside the canvas (dragging a size from
 * the library) to hit-test and convert pointer positions.
 */
let viewportElement: HTMLElement | null = null;

export function registerCanvasElement(el: HTMLElement | null): void {
  viewportElement = el;
}

export function getCanvasElement(): HTMLElement | null {
  return viewportElement;
}

/** Pointer position relative to the canvas, or null when outside it. */
export function canvasPointFromClient(
  clientX: number,
  clientY: number,
): { x: number; y: number } | null {
  const el = viewportElement;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const x = clientX - r.left;
  const y = clientY - r.top;
  if (x < 0 || y < 0 || x > r.width || y > r.height) return null;
  return { x, y };
}
