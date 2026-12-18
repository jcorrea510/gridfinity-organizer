/**
 * A designer that fails to load (e.g. its chunk is gone after an update) must
 * not take the whole app down, or the remembered workspace would bring the
 * failure back on every reload.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import App from '@/App';
import { useLayoutStore } from '@/state/layoutStore';
import { DEFAULT_PREFS, usePrefsStore } from '@/state/prefsStore';
import { useUiStore } from '@/state/uiStore';

vi.mock('@/features/designer/DesignerView', () => ({
  default: () => {
    throw new Error('Failed to fetch dynamically imported module');
  },
}));

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  useLayoutStore.getState().hydrate({ layouts: [], activeId: null });
  usePrefsStore.setState({ ...DEFAULT_PREFS, onboardingDismissed: true, workspace: 'designer' });
  useUiStore.setState({ dialog: null, confirm: null, contextMenu: null, mobilePanel: null });
});

it('shows a way back to the layouts when the designer fails to load', async () => {
  const user = userEvent.setup();
  render(<App />);
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('The bin designer couldn’t load.');
  // The rest of the app (top bar, workspace switch) keeps working.
  expect(screen.getByRole('radio', { name: 'Bin designer' })).toBeChecked();

  await user.click(screen.getByRole('button', { name: 'Back to layouts' }));
  expect(usePrefsStore.getState().workspace).toBe('layout');
  expect(screen.getByRole('main', { name: 'Workspace' })).toBeInTheDocument();
});
