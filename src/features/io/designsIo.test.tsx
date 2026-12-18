/**
 * The import and export dialogs carry saved bins along with layouts.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_BIN_PARAMS } from '@/lib/bin-generator/params';
import { createBin, createLayout } from '@/lib/layout/factory';
import { serializeLayouts } from '@/lib/persistence/serialize';
import { ExportDialog } from '@/features/io/ExportDialog';
import { ImportDialog } from '@/features/io/ImportDialog';
import { useDesignStore } from '@/state/designStore';
import { useLayoutStore } from '@/state/layoutStore';
import { useUiStore } from '@/state/uiStore';
import type { BinDesign } from '@/types/design';

const sorter: BinDesign = {
  id: 'design_sorter',
  name: 'Sorter',
  notes: '',
  color: 'green',
  params: { ...DEFAULT_BIN_PARAMS, gridX: 2, gridY: 1, compartmentsX: 3 },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const unused: BinDesign = { ...sorter, id: 'design_unused', name: 'Unused', color: 'red' };

beforeEach(() => {
  localStorage.clear();
  const l = createLayout('Bench', { grid: { cols: 4, rows: 4 } });
  l.bins = [createBin({ w: 2, d: 1, name: 'Sorter', designId: sorter.id })];
  useLayoutStore.getState().hydrate({ layouts: [l], activeId: l.id });
  useDesignStore.setState({ designs: [sorter, unused] });
  useUiStore.setState({ dialog: null, confirm: null, pendingImportText: null });
});

describe('export dialog', () => {
  it('copies the current layout with just the saved bins it uses', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn((_text: string) => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    useUiStore.setState({ dialog: 'export' });
    render(<ExportDialog />);
    expect(screen.getByText(/1 layout · 1 bins · 1 saved bin ·/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Copy JSON' }));
    const file = JSON.parse(writeText.mock.calls[0]![0]) as { designs: BinDesign[] };
    expect(file.designs.map((d) => d.id)).toEqual([sorter.id]);

    // All layouts is a full backup: every saved bin.
    await user.click(screen.getByRole('radio', { name: /All layouts/ }));
    expect(screen.getByText(/2 saved bins ·/)).toBeInTheDocument();
  });
});

describe('import dialog', () => {
  it('lists, imports and links the saved bins in a file', async () => {
    const user = userEvent.setup();
    const other = createLayout('From a friend', { grid: { cols: 4, rows: 4 } });
    const theirs = { ...sorter, id: 'design_theirs', name: 'Their sorter' };
    other.bins = [createBin({ w: 2, d: 1, designId: theirs.id })];
    const text = serializeLayouts([other], new Date(), [theirs, { ...sorter }]);
    const file = JSON.parse(text) as Record<string, unknown[]>;
    file.designs!.push({ broken: true });

    useUiStore.setState({ dialog: 'import' });
    render(<ImportDialog />);
    await user.click(screen.getByRole('button', { name: 'Paste JSON instead' }));
    fireEvent.change(screen.getByLabelText('Paste exported JSON'), {
      target: { value: JSON.stringify(file) },
    });
    await user.click(screen.getByRole('button', { name: 'Check JSON' }));

    expect(screen.getByText('Found 1 layout and 2 saved bins')).toBeInTheDocument();
    const details = screen.getByText(/repaired or skipped/).closest('details')!;
    expect(within(details).getByText('designs[2]')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Import 1 layout' }));
    const s = useDesignStore.getState();
    // The identical sorter is reused; the friend's new design is added.
    expect(s.designs.map((d) => d.id)).toEqual(['design_theirs', sorter.id, unused.id]);
    const imported = useLayoutStore.getState().layouts[useLayoutStore.getState().activeId!]!;
    expect(imported.name).toBe('From a friend');
    expect(imported.bins[0]!.designId).toBe('design_theirs');
    expect(useUiStore.getState().dialog).toBeNull();
  });
});
