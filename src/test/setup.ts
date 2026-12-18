import '@testing-library/jest-dom/vitest';

// Geometry tests run in the Node environment (no DOM); skip the DOM shims there.
if (typeof window !== 'undefined') {
  // --- jsdom gaps used by the UI -------------------------------------------

  if (!window.matchMedia) {
    window.matchMedia = (query: string) =>
      ({
        matches: query.includes('min-width: 1100px') || query.includes('min-width: 768px'),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList;
  }

  if (!('ResizeObserver' in window)) {
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }

  // <dialog> modal API is not implemented by jsdom.
  if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  }

  // Pointer capture is used by canvas interactions.
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;

  // Rulers draw on <canvas>; jsdom has no 2D context.
  HTMLCanvasElement.prototype.getContext = (() =>
    null) as unknown as HTMLCanvasElement['getContext'];
}
