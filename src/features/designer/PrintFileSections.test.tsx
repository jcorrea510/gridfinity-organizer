import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BinParams } from '@/lib/bin-generator/params';
import { createBin, createLayout } from '@/lib/layout/factory';
import type { GeometryResult } from '@/features/designer/geometryClient';
import { BinPrintSection, LayoutPrintSection } from '@/features/designer/PrintFileSections';
import type * as DownloadModule from '@/lib/utils/download';
import { useDesignStore } from '@/state/designStore';

const buildGeometry = vi.hoisted(() => vi.fn<(p: BinParams) => Promise<GeometryResult>>());
vi.mock('@/features/designer/geometryClient', () => ({ buildGeometry }));
const downloadBlob = vi.hoisted(() => vi.fn());
vi.mock('@/lib/utils/download', async (importOriginal) => ({
  ...(await importOriginal<typeof DownloadModule>()),
  downloadBlob,
}));

beforeEach(() => {
  const mesh = { positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) };
  buildGeometry.mockReset();
  buildGeometry.mockResolvedValue({
    geometry: {
      print: mesh,
      preview: mesh,
      volumeMm3: 1,
      triangleCount: 1,
      bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    },
    ms: 1,
  });
  downloadBlob.mockReset();
  useDesignStore.setState({ designs: [] });
});

describe('BinPrintSection', () => {
  it('names an unnamed bin’s file by its size', async () => {
    const user = userEvent.setup();
    render(<BinPrintSection bin={createBin({ w: 2, d: 3, h: 6 })} />);
    await user.click(screen.getByRole('button', { name: 'Download STL' }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    expect(downloadBlob.mock.calls[0]![0]).toMatch(/^gridfinity-2x3x6u/);
    expect(screen.getByRole('button', { name: 'Download STL' })).toBeEnabled();
  });

  it('keeps a named bin’s name', async () => {
    const user = userEvent.setup();
    render(<BinPrintSection bin={createBin({ w: 1, d: 1, h: 3, name: 'M3 nuts' })} />);
    await user.click(screen.getByRole('button', { name: 'Download STL' }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    expect(downloadBlob.mock.calls[0]![0]).toBe('m3-nuts-1x1x3u.stl');
  });
});

describe('LayoutPrintSection', () => {
  it('counts bins and parts in plain words', () => {
    const { rerender } = render(<LayoutPrintSection layout={createLayout('Empty')} />);
    expect(screen.getByText('Add bins to download their print files.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download all/ })).toBeDisabled();

    rerender(<LayoutPrintSection layout={createLayout('One', { bins: [createBin()] })} />);
    expect(screen.getByText(/^1 bin, in one zip/)).toBeInTheDocument();

    const same = () => createBin({ w: 1, d: 1, h: 3 });
    rerender(
      <LayoutPrintSection
        layout={createLayout('Three', { bins: [same(), same(), createBin({ w: 2, d: 1 })] })}
      />,
    );
    expect(screen.getByText(/^3 bins as 2 different parts/)).toBeInTheDocument();
  });
});
