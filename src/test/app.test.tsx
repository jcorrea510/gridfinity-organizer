import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '@/App';
import { selectActiveLayout, useLayoutStore } from '@/state/layoutStore';
import { DEFAULT_PREFS, usePrefsStore } from '@/state/prefsStore';
import { useUiStore } from '@/state/uiStore';
import { useViewStore } from '@/state/viewStore';

const active = () => selectActiveLayout(useLayoutStore.getState())!;

beforeEach(() => {
  localStorage.clear();
  useLayoutStore.getState().hydrate({ layouts: [], activeId: null });
  usePrefsStore.setState({ ...DEFAULT_PREFS, onboardingDismissed: true });
  useUiStore.setState({ dialog: null, confirm: null, contextMenu: null, mobilePanel: null });
  useViewStore.setState({ clipboard: null });
});

describe('App', () => {
  it('shows the empty state and adds a bin from the library', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByText('No bins yet')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add 2 by 3 bin' }));
    expect(active().bins).toHaveLength(1);
    expect(active().bins[0]).toMatchObject({ w: 2, d: 3, x: 0, y: 0 });
    expect(screen.queryByText('No bins yet')).not.toBeInTheDocument();

    // The inspector opens for the new bin and shows exact dimensions.
    const inspector = screen.getByRole('complementary', { name: 'Inspector' });
    expect(within(inspector).getAllByText('2 × 3 · 83.5 × 125.5 mm').length).toBeGreaterThan(0);
    await user.type(within(inspector).getByLabelText('Name'), 'M3 Screws');
    expect(active().bins[0]!.name).toBe('M3 Screws');
    expect(screen.getByRole('img', { name: /M3 Screws, 2 by 3/ })).toBeInTheDocument();
  });

  it('deletes with the keyboard and undoes typing as a single step', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Add 1 by 1 bin' }));
    const inspector = screen.getByRole('complementary', { name: 'Inspector' });
    await user.type(within(inspector).getByLabelText('Name'), 'Nuts');
    act(() => (document.activeElement as HTMLElement).blur());

    await user.keyboard('{Delete}');
    expect(active().bins).toHaveLength(0);
    await user.keyboard('{Control>}z{/Control}');
    expect(active().bins).toHaveLength(1);
    await user.keyboard('{Control>}z{/Control}');
    expect(active().bins[0]!.name).toBe('');
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    expect(active().bins[0]!.name).toBe('Nuts');
  });

  it('switches layouts from the layout menu', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /Current layout/ }));
    await user.click(screen.getByRole('menuitem', { name: /3D Printer Toolkit/ }));
    expect(active().name).toBe('3D Printer Toolkit');
    expect(screen.getAllByRole('img', { name: /Nozzles 0\.4/ })).toHaveLength(1);
    expect(useLayoutStore.getState().order).toHaveLength(2);
  });

  it('confirms before clearing a layout', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Add 1 by 1 bin' }));
    await user.click(screen.getByRole('tab', { name: 'Layout' }));
    await user.click(screen.getByRole('button', { name: 'Clear all bins…' }));
    expect(active().bins).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Clear layout' }));
    expect(active().bins).toHaveLength(0);
  });
});
