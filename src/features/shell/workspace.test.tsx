/**
 * The Layout / Bin designer switch in each shell, and the library's "My bins".
 */
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import { DEFAULT_BIN_PARAMS } from '@/lib/bin-generator/params';
import { useDesignStore } from '@/state/designStore';
import { selectActiveLayout, useLayoutStore } from '@/state/layoutStore';
import { DEFAULT_PREFS, usePrefsStore } from '@/state/prefsStore';
import { useUiStore } from '@/state/uiStore';
import type { BinDesign } from '@/types/design';

// The real designer needs WebGL and a worker; the shells only need a stand-in.
vi.mock('@/features/designer/DesignerView', () => ({
  default: ({ variant }: { variant: string }) => (
    <div data-testid="bin-designer">Designer ({variant})</div>
  ),
}));

const active = () => selectActiveLayout(useLayoutStore.getState())!;
const workspace = () => usePrefsStore.getState().workspace;

const drillBits: BinDesign = {
  id: 'design_bits',
  name: 'Drill bits',
  notes: '',
  color: 'blue',
  params: { ...DEFAULT_BIN_PARAMS, gridX: 3, gridY: 1, heightUnits: 4, compartmentsX: 5 },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const realMatchMedia = window.matchMedia;
function useScreen(width: number) {
  window.matchMedia = (query: string) => {
    const min = Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? 0);
    return { ...realMatchMedia(query), matches: width >= min, media: query } as MediaQueryList;
  };
}

beforeEach(() => {
  localStorage.clear();
  useLayoutStore.getState().hydrate({ layouts: [], activeId: null });
  usePrefsStore.setState({ ...DEFAULT_PREFS, onboardingDismissed: true });
  useUiStore.setState({ dialog: null, confirm: null, contextMenu: null, mobilePanel: null });
  useDesignStore.setState({ designs: [drillBits] });
  useDesignStore.getState().newDraft();
});

afterEach(() => {
  window.matchMedia = realMatchMedia;
});

describe('workspace switch', () => {
  it('swaps the layout editor for the designer on desktop and back', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Inspector' })).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Bin designer' }));
    expect(workspace()).toBe('designer');
    expect(await screen.findByTestId('bin-designer')).toHaveTextContent('Designer (desktop)');
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Inspector' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('complementary', { name: 'Library and settings' }),
    ).not.toBeInTheDocument();
    // Import and export stay available.
    expect(screen.getByRole('button', { name: 'Import layouts' })).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Drawer layout' }));
    expect(workspace()).toBe('layout');
    expect(screen.queryByTestId('bin-designer')).not.toBeInTheDocument();
  });

  it('opens in the workspace used last', async () => {
    usePrefsStore.setState({ workspace: 'designer' });
    render(<App />);
    expect(await screen.findByTestId('bin-designer')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Bin designer' })).toBeChecked();
  });

  it('hides the library drawer button on tablets', async () => {
    useScreen(900);
    const user = userEvent.setup();
    render(<App />);
    expect(
      screen.getByRole('button', { name: 'Show library and layout settings' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show library and layout settings' }));
    expect(useUiStore.getState().mobilePanel).toBe('library');

    await user.click(screen.getByRole('radio', { name: 'Bin designer' }));
    expect(await screen.findByTestId('bin-designer')).toHaveTextContent('tablet');
    expect(
      screen.queryByRole('button', { name: 'Show library and layout settings' }),
    ).not.toBeInTheDocument();
    // The library sheet closed and won't come back by itself.
    expect(useUiStore.getState().mobilePanel).toBeNull();
  });

  it('hides the bottom bar and sheets on phones', async () => {
    useScreen(400);
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByRole('navigation', { name: 'Panels' })).toBeInTheDocument();
    act(() => useUiStore.getState().setMobilePanel('inspector'));

    await user.click(screen.getByRole('radio', { name: 'Bin designer' }));
    expect(await screen.findByTestId('bin-designer')).toHaveTextContent('mobile');
    expect(screen.queryByRole('navigation', { name: 'Panels' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });
});

describe('My bins in the library', () => {
  it('places a saved bin with its design and shows renames', async () => {
    const user = userEvent.setup();
    render(<App />);
    const list = screen.getByRole('list', { name: 'Saved bins' });
    await user.click(within(list).getByRole('button', { name: 'Add Drill bits' }));
    expect(active().bins).toHaveLength(1);
    expect(active().bins[0]).toMatchObject({ w: 3, d: 1, h: 4, designId: 'design_bits' });
    const inspector = screen.getByRole('complementary', { name: 'Inspector' });
    expect(within(inspector).getByText(/From the saved bin “Drill bits”/)).toBeInTheDocument();

    act(() => useDesignStore.getState().renameDesign('design_bits', 'Bits and drivers'));
    expect(within(list).getByRole('button', { name: 'Add Bits and drivers' })).toBeInTheDocument();
    expect(within(list).queryByRole('button', { name: 'Add Drill bits' })).not.toBeInTheDocument();
  });

  it('opens a saved bin in the designer', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Edit Drill bits in the bin designer' }));
    expect(workspace()).toBe('designer');
    expect(useDesignStore.getState().draft.designId).toBe('design_bits');
    expect(await screen.findByTestId('bin-designer')).toBeInTheDocument();
  });

  it('survives its design being deleted', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Add Drill bits' }));
    act(() => useDesignStore.getState().deleteDesign('design_bits'));
    expect(screen.queryByRole('list', { name: 'Saved bins' })).not.toBeInTheDocument();
    // The placed bin is still there and still selectable.
    expect(active().bins).toHaveLength(1);
    expect(screen.getByRole('img', { name: /Drill bits, 3 by 1, 4U/ })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Inspector' })).toBeInTheDocument();
  });
});
