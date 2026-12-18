import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MeshData } from '@/lib/bin-generator/generate';
import { BinViewport, type BinViewportProps } from '@/features/designer/BinViewport';

/**
 * jsdom has no WebGL. By default the real renderer fails to start (the
 * "unavailable" fallback); `webgl.enabled` swaps in a fake renderer that
 * records what the scene does with it.
 */
const webgl = vi.hoisted(() => ({
  enabled: false,
  renderers: [] as {
    domElement: HTMLCanvasElement;
    pixelRatio: number;
    renders: number;
    disposed: boolean;
    contextLossForced: boolean;
  }[],
}));

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof THREE>();
  class FakeRenderer {
    domElement = document.createElement('canvas');
    shadowMap = { enabled: false, type: 0 };
    outputColorSpace = '';
    toneMapping = 0;
    localClippingEnabled = false;
    pixelRatio = 1;
    renders = 0;
    disposed = false;
    contextLossForced = false;
    constructor() {
      if (!webgl.enabled) throw new Error('Error creating WebGL context.');
      webgl.renderers.push(this);
    }
    setPixelRatio(r: number) {
      this.pixelRatio = r;
    }
    getPixelRatio() {
      return this.pixelRatio;
    }
    setClearColor() {}
    setSize() {}
    render() {
      this.renders++;
    }
    dispose() {
      this.disposed = true;
    }
    forceContextLoss() {
      this.contextLossForced = true;
    }
  }
  class FakePMREMGenerator {
    fromScene() {
      return new actual.WebGLRenderTarget(1, 1);
    }
    dispose() {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer, PMREMGenerator: FakePMREMGenerator };
});

function tetra(scale = 10): MeshData {
  const s = scale;
  return {
    positions: new Float32Array([0, 0, 0, s, 0, 0, 0, s, 0, 0, 0, s]),
    indices: new Uint32Array([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]),
  };
}

const baseProps: BinViewportProps = {
  mesh: null,
  color: 'var(--bin-blue)',
  section: false,
  showEdges: true,
  view: { preset: 'iso', nonce: 0 },
};

const nextFrame = () => act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));

beforeEach(() => {
  webgl.enabled = true;
  webgl.renderers.length = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('BinViewport', () => {
  it('shows a text fallback when WebGL is unavailable', async () => {
    webgl.enabled = false;
    render(<BinViewport {...baseProps} />);
    expect(await screen.findByText(/can’t show the 3D preview/)).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByTestId('bin-viewport')).toHaveAttribute('data-status', 'unavailable');
  });

  it('has an accessible name and description', () => {
    render(
      <>
        <BinViewport {...baseProps} label="3D preview of “Bits”" describedBy="desc" />
        <p id="desc">A 2 by 2 bin.</p>
      </>,
    );
    const view = screen.getByRole('img', { name: '3D preview of “Bits”' });
    expect(view).toHaveAccessibleDescription('A 2 by 2 bin.');
  });

  it('renders on demand, caps the pixel ratio and frees the renderer on unmount', async () => {
    vi.stubGlobal('devicePixelRatio', 3);
    const { unmount, rerender } = render(<BinViewport {...baseProps} mesh={tetra()} />);
    const r = webgl.renderers[0]!;
    expect(r.pixelRatio).toBe(2);
    await nextFrame();
    const drawn = r.renders;
    expect(drawn).toBeGreaterThan(0);

    // Idle: no further frames.
    await nextFrame();
    await nextFrame();
    expect(r.renders).toBe(drawn);

    // A prop change draws one more frame.
    rerender(<BinViewport {...baseProps} mesh={tetra()} section />);
    await nextFrame();
    expect(r.renders).toBe(drawn + 1);

    const canvas = r.domElement;
    expect(canvas.isConnected).toBe(true);
    unmount();
    expect(r.disposed).toBe(true);
    expect(r.contextLossForced).toBe(true);
    expect(canvas.isConnected).toBe(false);
  });

  it('disposes the old geometry when the mesh changes', () => {
    const dispose = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose');
    const first = tetra(10);
    const { rerender } = render(<BinViewport {...baseProps} mesh={first} />);
    dispose.mockClear();
    rerender(<BinViewport {...baseProps} mesh={tetra(20)} />);
    // The bin geometry, its edge outline and the resized bed grid.
    expect(dispose.mock.calls.length).toBeGreaterThanOrEqual(3);

    // Many changes in a row don't pile up geometry: each swap frees what it replaced.
    dispose.mockClear();
    for (let i = 0; i < 20; i++) rerender(<BinViewport {...baseProps} mesh={tetra(10 + i)} />);
    expect(dispose.mock.calls.length).toBeGreaterThanOrEqual(60);
  });

  it('skips work when the same mesh comes back', () => {
    const mesh = tetra();
    const { rerender } = render(<BinViewport {...baseProps} mesh={mesh} />);
    const dispose = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose');
    rerender(<BinViewport {...baseProps} mesh={mesh} color="var(--bin-red)" />);
    expect(dispose).not.toHaveBeenCalled();
  });

  it('builds edge outlines only while they are shown', () => {
    const edges = vi.spyOn(THREE, 'EdgesGeometry');
    const { rerender } = render(<BinViewport {...baseProps} mesh={tetra()} showEdges={false} />);
    expect(edges).not.toHaveBeenCalled();
    rerender(<BinViewport {...baseProps} mesh={tetra()} showEdges />);
    expect(edges).toHaveBeenCalledTimes(1);
  });

  it('recovers from a lost WebGL context', async () => {
    const user = userEvent.setup();
    const onStatusChange = vi.fn();
    render(<BinViewport {...baseProps} mesh={tetra()} onStatusChange={onStatusChange} />);
    const r = webgl.renderers[0]!;

    const lost = new Event('webglcontextlost', { cancelable: true });
    act(() => {
      r.domElement.dispatchEvent(lost);
    });
    expect(lost.defaultPrevented).toBe(true); // Asks the browser to restore it.
    expect(screen.getByText(/graphics driver reset/)).toBeInTheDocument();
    expect(onStatusChange).toHaveBeenLastCalledWith('lost');

    // The browser restores it by itself...
    act(() => {
      fireEvent(r.domElement, new Event('webglcontextrestored'));
    });
    expect(screen.queryByText(/graphics driver reset/)).not.toBeInTheDocument();
    expect(onStatusChange).toHaveBeenLastCalledWith('ready');

    // ...or the user restarts the view, which makes a new renderer.
    act(() => {
      r.domElement.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    });
    await user.click(screen.getByRole('button', { name: 'Restart 3D preview' }));
    expect(webgl.renderers).toHaveLength(2);
    expect(r.disposed).toBe(true);
    expect(screen.getByRole('img')).toBeInTheDocument();
  });

  it('follows theme changes without being re-created', async () => {
    const { container } = render(<BinViewport {...baseProps} mesh={tetra()} />);
    const r = webgl.renderers[0]!;
    await nextFrame();
    const drawn = r.renders;
    document.documentElement.dataset.theme = 'dark';
    await act(async () => {
      await Promise.resolve(); // MutationObserver callback
    });
    await nextFrame();
    expect(r.renders).toBe(drawn + 1);
    expect(webgl.renderers).toHaveLength(1);
    expect(container.querySelectorAll('canvas')).toHaveLength(1);
    delete document.documentElement.dataset.theme;
  });
});
