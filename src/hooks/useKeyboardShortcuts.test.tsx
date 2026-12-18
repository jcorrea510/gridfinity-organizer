/**
 * Keyboard shortcuts in each workspace: the layout editor's keys must never
 * act on a layout the user can't see while the bin designer is open.
 */
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBin, createLayout } from '@/lib/layout/factory';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { serializeClipboard } from '@/state/commands';
import { getActiveLayout, useLayoutStore } from '@/state/layoutStore';
import { usePrefsStore } from '@/state/prefsStore';
import { useToastStore } from '@/state/toastStore';
import { useUiStore } from '@/state/uiStore';
import { useViewStore } from '@/state/viewStore';

const bins = () => getActiveLayout()!.bins;
const store = () => useLayoutStore.getState();

function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
}
const mod = { ctrlKey: true, metaKey: true };

function paste(text: string) {
  const e = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(e, 'clipboardData', { value: { getData: () => text } });
  document.body.dispatchEvent(e);
  return e;
}

let unmount: () => void;

beforeEach(() => {
  const layout = createLayout('Drawer', {
    grid: { cols: 6, rows: 6 },
    bins: [createBin({ id: 'bin_a', x: 0, y: 0, w: 1, d: 1 })],
  });
  store().hydrate({ layouts: [layout], activeId: layout.id });
  useUiStore.setState({ dialog: null, confirm: null, contextMenu: null });
  useToastStore.setState({ toasts: [] });
  usePrefsStore.getState().setPrefs({ workspace: 'layout' });
  ({ unmount } = renderHook(() => useKeyboardShortcuts()));
});

afterEach(() => unmount());

describe('in the layout editor', () => {
  it('edits the layout', () => {
    store().select(['bin_a']);
    press('ArrowRight');
    expect(bins()[0]!.x).toBe(1);
    press('z', mod);
    expect(bins()[0]!.x).toBe(0);
    press('Delete');
    expect(bins()).toEqual([]);
  });
});

describe('in the bin designer', () => {
  beforeEach(() => {
    store().select(['bin_a']);
    usePrefsStore.getState().setPrefs({ workspace: 'designer' });
  });

  it('leaves the hidden layout alone', () => {
    for (const [key, init] of [
      ['ArrowRight', {}],
      ['Delete', {}],
      ['Backspace', {}],
      ['r', {}],
      ['n', {}],
      [']', {}],
      ['d', mod],
      ['a', mod],
      ['z', mod],
      ['y', mod],
      ['Escape', {}],
    ] as const) {
      const e = press(key, init);
      expect(e.defaultPrevented, key).toBe(false);
    }
    expect(bins()).toHaveLength(1);
    expect(bins()[0]).toMatchObject({ x: 0, y: 0, w: 1, d: 1 });
    // Selection survives for when the user comes back.
    expect(store().selection).toEqual(['bin_a']);
    expect(useViewStore.getState().clipboard).toBeNull();
  });

  it('does not undo layout edits', () => {
    usePrefsStore.getState().setPrefs({ workspace: 'layout' });
    press('ArrowDown');
    usePrefsStore.getState().setPrefs({ workspace: 'designer' });
    press('z', mod);
    expect(bins()[0]!.y).toBe(1);
  });

  it('does not copy or paste bins', () => {
    press('c', mod);
    expect(useViewStore.getState().clipboard).toBeNull();
    const e = paste(serializeClipboard([createBin({ x: 3, y: 3 })]));
    expect(e.defaultPrevented).toBe(false);
    expect(bins()).toHaveLength(1);
  });

  it('keeps app-wide shortcuts', () => {
    expect(press('o', mod).defaultPrevented).toBe(true);
    expect(useUiStore.getState().dialog).toBe('import');
    useUiStore.setState({ dialog: null });
    press('e', mod);
    expect(useUiStore.getState().dialog).toBe('export');
    useUiStore.setState({ dialog: null });
    press('?');
    expect(useUiStore.getState().dialog).toBe('shortcuts');
  });

  it('never opens the browser’s save dialog, even while typing', () => {
    const input = document.createElement('input');
    document.body.append(input);
    try {
      expect(press('s', mod, input).defaultPrevented).toBe(true);
      expect(useToastStore.getState().toasts.at(-1)?.title).toMatch(/Save bin/);
      // Other keys in a text field are the field's own.
      expect(press('o', mod, input).defaultPrevented).toBe(false);
      expect(useUiStore.getState().dialog).toBeNull();
    } finally {
      input.remove();
    }
  });

  it('lets the designer handle its own keys first', () => {
    const el = document.createElement('div');
    document.body.append(el);
    el.addEventListener('keydown', (e) => e.preventDefault());
    try {
      press('s', mod, el);
      expect(useToastStore.getState().toasts).toEqual([]);
    } finally {
      el.remove();
    }
  });
});
