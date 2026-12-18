import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DEFAULT_BIN_PARAMS, type BinParams } from '@/lib/bin-generator/params';
import type { GeometryResult } from '@/features/designer/geometryClient';
import DesignerView from '@/features/designer/DesignerView';
import type * as DownloadModule from '@/lib/utils/download';
import { useDesignStorageStatus, useDesignStore } from '@/state/designStore';
import { selectActiveLayout, useLayoutStore } from '@/state/layoutStore';
import { DEFAULT_PREFS, usePrefsStore } from '@/state/prefsStore';
import { useToastStore } from '@/state/toastStore';
import { useUiStore } from '@/state/uiStore';
import type { BinDesign } from '@/types/design';

const buildGeometry = vi.hoisted(() => vi.fn<(p: BinParams) => Promise<GeometryResult>>());
vi.mock('@/features/designer/geometryClient', () => ({ buildGeometry }));
const downloadBlob = vi.hoisted(() => vi.fn());
vi.mock('@/lib/utils/download', async (importOriginal) => ({
  ...(await importOriginal<typeof DownloadModule>()),
  downloadBlob,
}));

const results = new Map<string, GeometryResult>();
function fakeBuild(p: BinParams): Promise<GeometryResult> {
  const key = JSON.stringify(p);
  let r = results.get(key);
  if (!r) {
    const mesh = {
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      indices: new Uint32Array([0, 1, 2]),
    };
    r = {
      geometry: {
        print: mesh,
        preview: mesh,
        volumeMm3: 12_300,
        triangleCount: 1000 * p.gridX,
        bounds: { min: [0, 0, 0], max: [1, 1, 1] },
      },
      ms: 42,
    };
    results.set(key, r);
  }
  return Promise.resolve(r);
}

const store = () => useDesignStore.getState();

function design(name: string, params: Partial<BinParams> = {}): BinDesign {
  const now = new Date().toISOString();
  return {
    id: `design_${name.toLowerCase().replace(/\W/g, '')}`,
    name,
    notes: '',
    color: 'blue',
    params: { ...DEFAULT_BIN_PARAMS, ...params },
    createdAt: now,
    updatedAt: now,
  };
}

function renderDesigner() {
  const user = userEvent.setup();
  render(
    <>
      <DesignerView variant="desktop" />
      <ConfirmDialog />
    </>,
  );
  return {
    user,
    settings: screen.getByRole('complementary', { name: 'Bin settings' }),
    save: screen.getByRole('complementary', { name: 'Save and print' }),
  };
}

const builtStatus = () => screen.findByText(/triangles · .* built in/, {}, { timeout: 2000 });

beforeEach(() => {
  localStorage.clear();
  results.clear();
  buildGeometry.mockReset();
  buildGeometry.mockImplementation(fakeBuild);
  downloadBlob.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  useLayoutStore.getState().hydrate({ layouts: [], activeId: null });
  usePrefsStore.setState({ ...DEFAULT_PREFS, workspace: 'designer', onboardingDismissed: true });
  useUiStore.setState({ dialog: null, confirm: null });
  useToastStore.setState({ toasts: [] });
  useDesignStore.setState({ designs: [] });
  store().newDraft();
});
afterEach(() => {
  delete document.documentElement.dataset.theme;
});

describe('DesignerView', () => {
  it('shows the size, build status and a text fallback for the 3D view', async () => {
    const { user, settings } = renderDesigner();
    expect(screen.getByTestId('bin-designer')).toBeInTheDocument();
    expect(screen.getByTestId('designer-size')).toHaveTextContent('83.5 × 83.5 × 46.4 mm');

    const status = await builtStatus();
    expect(status.closest('[role="status"]')).toHaveTextContent(
      '2,000 triangles · 12.3 cm³ solid · built in 42 ms',
    );
    // jsdom has no WebGL: the viewport says so instead of failing.
    expect(await screen.findByText(/can’t show the 3D preview/)).toBeInTheDocument();

    await user.click(within(settings).getByRole('button', { name: 'Increase Width' }));
    expect(screen.getByTestId('designer-size')).toHaveTextContent('125.5 × 83.5 × 46.4 mm');
    expect(within(settings).getByRole('spinbutton', { name: 'Width' })).toHaveValue('3');
    expect(await screen.findByText(/3,000 triangles/)).toBeInTheDocument();
  });

  it('labels every control', () => {
    renderDesigner();
    for (const name of ['Width', 'Depth', 'Height', 'Across']) {
      expect(screen.getByRole('spinbutton', { name })).toBeInTheDocument();
    }
    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveAccessibleName();
    }
    expect(screen.getByLabelText('Name', { exact: true })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Colour' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Label shelf' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Download print file' })).toBeInTheDocument();
  });

  it('shows an error but keeps the last good result', async () => {
    const { user, settings } = renderDesigner();
    await builtStatus();
    buildGeometry.mockRejectedValueOnce(new Error('the dividers overlap'));
    await user.click(within(settings).getByRole('button', { name: 'Increase Across' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t build this bin. The dividers overlap.');
    expect(alert).toHaveTextContent('last version that worked');
    expect(alert).toHaveTextContent('Fewer compartments');
  });

  it('does not suggest changing the bin when the 3D engine failed', async () => {
    const { user, settings } = renderDesigner();
    await builtStatus();
    buildGeometry.mockRejectedValueOnce(
      Object.assign(new Error('The 3D engine could not be loaded (offline).'), { kind: 'engine' }),
    );
    await user.click(within(settings).getByRole('button', { name: 'Increase Across' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The 3D engine could not be loaded (offline).');
    expect(alert).not.toHaveTextContent('Fewer compartments');
  });

  it('saves a new bin, tracks changes and reverts them', async () => {
    const { user, settings, save } = renderDesigner();
    await user.type(within(save).getByLabelText('Name', { exact: true }), 'Drill bits');
    expect(within(save).getByText('Not saved yet')).toBeInTheDocument();
    await user.click(within(save).getByRole('button', { name: 'Save bin' }));

    expect(within(save).getByRole('list', { name: 'Saved bins' })).toHaveTextContent('Drill bits');
    expect(within(save).getByText('Saved')).toBeInTheDocument();
    expect(within(save).getByRole('button', { name: 'Save changes' })).toBeDisabled();

    await user.click(within(settings).getByRole('button', { name: 'Increase Width' }));
    expect(within(save).getByText('Unsaved changes')).toBeInTheDocument();
    expect(within(save).getByText(/^Unsaved ·/)).toBeInTheDocument();

    await user.click(within(save).getByRole('button', { name: 'Revert' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Revert' }));
    expect(store().draft.params.gridX).toBe(2);
    expect(within(save).getByText('Saved')).toBeInTheDocument();
  });

  it('says when a saved bin could not be stored in the browser', async () => {
    const { user, save } = renderDesigner();
    await user.type(within(save).getByLabelText('Name', { exact: true }), 'Drill bits');
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    await user.click(within(save).getByRole('button', { name: 'Save bin' }));
    expect(within(save).getByText('Saved in this tab only')).toBeInTheDocument();
    expect(within(save).queryByText('Saved')).toBeNull();

    // Storage works again: the next change is stored and the warning goes.
    setItem.mockRestore();
    await user.type(within(save).getByLabelText('Name', { exact: true }), '!');
    await user.click(within(save).getByRole('button', { name: 'Save changes' }));
    expect(within(save).getByText('Saved')).toBeInTheDocument();
    expect(useDesignStorageStatus.getState().error).toBeNull();
  });

  it('saves with Ctrl+S, also while typing in a field', async () => {
    const { user, save } = renderDesigner();
    const name = within(save).getByLabelText('Name', { exact: true });
    await user.type(name, 'Nuts');
    await user.keyboard('{Control>}s{/Control}');
    expect(store().designs.map((d) => d.name)).toEqual(['Nuts']);
    expect(name).toHaveFocus();

    // Ctrl+Shift+S saves a copy.
    await user.keyboard('{Control>}{Shift>}s{/Shift}{/Control}');
    expect(store().designs.map((d) => d.name)).toEqual(['Nuts copy', 'Nuts']);
  });

  it('asks before throwing away unsaved changes', async () => {
    useDesignStore.setState({ designs: [design('Alpha'), design('Beta', { gridX: 4 })] });
    store().openDesign('design_alpha');
    const { user, settings, save } = renderDesigner();
    const list = within(save).getByRole('list', { name: 'Saved bins' });

    // Clean draft: opens straight away.
    await user.click(within(list).getByRole('button', { name: /^Beta/ }));
    expect(store().draft.designId).toBe('design_beta');

    await user.click(within(settings).getByRole('button', { name: 'Increase Width' }));
    await user.click(within(list).getByRole('button', { name: /^Alpha/ }));
    expect(screen.getByRole('heading', { name: 'Discard unsaved changes?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(store().draft.designId).toBe('design_beta');
    expect(store().draft.params.gridX).toBe(5);

    await user.click(within(list).getByRole('button', { name: /^Alpha/ }));
    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(store().draft.designId).toBe('design_alpha');
    expect(store().draft.params.gridX).toBe(2);
  });

  it('asks before a preset or New replaces an unsaved bin', async () => {
    const { user, settings, save } = renderDesigner();
    const presets = within(settings).getByRole('list', { name: 'Presets' });

    // An untouched draft is replaced without asking.
    await user.click(within(presets).getByRole('button', { name: /^Screw sorter/ }));
    expect(store().draft.params.compartmentsX).toBe(3);
    expect(within(presets).getByRole('button', { name: /^Screw sorter/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.type(within(save).getByLabelText('Name', { exact: true }), 'Sorter');
    await user.click(within(save).getByRole('button', { name: 'New bin' }));
    expect(
      screen.getByRole('heading', { name: 'Discard the bin you’re designing?' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Discard bin' }));
    expect(store().draft.name).toBe('');
    expect(store().draft.params).toEqual(DEFAULT_BIN_PARAMS);
  });

  it('deletes with undo, and undo reconnects the open bin', async () => {
    useDesignStore.setState({ designs: [design('Alpha'), design('Beta')] });
    store().openDesign('design_alpha');
    const { user, save } = renderDesigner();

    await user.click(within(save).getByRole('button', { name: 'More for Alpha' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(store().designs.map((d) => d.name)).toEqual(['Beta']);
    expect(within(save).getByText('Not saved yet')).toBeInTheDocument();
    // Focus moves to the row that took its place.
    await waitFor(() => expect(within(save).getByRole('button', { name: /^Beta/ })).toHaveFocus());

    const toast = useToastStore.getState().toasts.at(-1)!;
    expect(toast.title).toBe('Deleted “Alpha”');
    act(() => toast.action!.onClick());
    expect(store().designs.map((d) => d.name)).toEqual(['Alpha', 'Beta']);
    expect(store().draft.designId).toBe('design_alpha');
    expect(within(save).getByText('Saved')).toBeInTheDocument();
  });

  it('renames and duplicates from the row menu', async () => {
    useDesignStore.setState({ designs: [design('Alpha')] });
    const { user, save } = renderDesigner();

    await user.click(within(save).getByRole('button', { name: 'More for Alpha' }));
    await user.click(screen.getByRole('menuitem', { name: 'Rename' }));
    const field = within(save).getByRole('textbox', { name: 'Rename Alpha' });
    expect(field).toHaveFocus();
    await user.clear(field);
    await user.type(field, 'Hex keys{Enter}');
    expect(store().designs[0]!.name).toBe('Hex keys');
    await waitFor(() =>
      expect(within(save).getByRole('button', { name: /^Hex keys/ })).toHaveFocus(),
    );

    // Escape cancels.
    await user.click(within(save).getByRole('button', { name: 'More for Hex keys' }));
    await user.click(screen.getByRole('menuitem', { name: 'Rename' }));
    await user.type(within(save).getByRole('textbox', { name: 'Rename Hex keys' }), 'xx{Escape}');
    expect(store().designs[0]!.name).toBe('Hex keys');

    await user.click(within(save).getByRole('button', { name: 'More for Hex keys' }));
    await user.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    expect(store().designs.map((d) => d.name)).toEqual(['Hex keys', 'Hex keys copy']);
  });

  it('downloads print files named after the bin', async () => {
    const { user, settings, save } = renderDesigner();
    await user.click(within(settings).getByRole('button', { name: 'Increase Width' }));
    await user.click(within(save).getByRole('button', { name: 'STL' }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(1));
    expect(downloadBlob.mock.calls[0]![0]).toBe('gridfinity-3x2x6u-lip.stl');

    await user.type(within(save).getByLabelText('Name', { exact: true }), 'Drill bits');
    await user.click(within(save).getByRole('button', { name: '3MF' }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(2));
    expect(downloadBlob.mock.calls[1]![0]).toBe('drill-bits-3x2x6u.3mf');
  });

  it('saves and places the bin in the open layout', async () => {
    const { user, save } = renderDesigner();
    await user.type(within(save).getByLabelText('Name', { exact: true }), 'Pens');
    await user.click(within(save).getByRole('button', { name: /^Place in/ }));
    expect(store().designs.map((d) => d.name)).toEqual(['Pens']);
    expect(usePrefsStore.getState().workspace).toBe('layout');
    await waitFor(() =>
      expect(selectActiveLayout(useLayoutStore.getState())!.bins).toHaveLength(1),
    );
    const bin = selectActiveLayout(useLayoutStore.getState())!.bins[0]!;
    expect(bin).toMatchObject({ name: 'Pens', designId: store().designs[0]!.id });
  });
});
