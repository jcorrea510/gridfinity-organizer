/**
 * Global keyboard shortcuts and clipboard integration.
 *
 * Shortcuts never fire while the user types in a text field. Arrow keys are
 * left alone when focus is in a widget that uses them itself (menus, radio
 * groups, selects…).
 */
import { useEffect } from 'react';
import { LIMITS } from '@/config/gridfinity';
import { isEditableTarget, isModKey } from '@/lib/utils/platform';
import * as cmd from '@/state/commands';
import { getActiveLayout, useLayoutStore } from '@/state/layoutStore';
import { usePrefsStore } from '@/state/prefsStore';
import { toast } from '@/state/toastStore';
import { useUiStore } from '@/state/uiStore';
import { getViewport, useViewStore } from '@/state/viewStore';

const ARROW_WIDGETS =
  '[role="radiogroup"],[role="menu"],[role="tablist"],[role="listbox"],[role="slider"],select,[role="spinbutton"]';

function usesArrows(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(ARROW_WIDGETS) !== null;
}

/**
 * True when the user has selected page text they probably want to copy. When
 * the canvas has focus, copy/paste always acts on bins (a stale selection
 * left in some input must not hijack the shortcut).
 */
function hasTextSelection(): boolean {
  if (document.activeElement?.id === 'canvas-viewport') return false;
  const sel = window.getSelection();
  return !!sel && sel.type === 'Range' && sel.toString().length > 0;
}

export function useKeyboardShortcuts(): void {
  useEffect(() => {
    let copiedByShortcut = false;
    let pendingPaste: ReturnType<typeof setTimeout> | null = null;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const ui = useUiStore.getState();
      // Dialogs handle their own keys (the native <dialog> traps focus).
      if (ui.dialog || ui.confirm) return;
      const editable = isEditableTarget(e.target);
      const mod = isModKey(e);
      const key = e.key;
      const lower = key.toLowerCase();
      const store = useLayoutStore.getState();

      // The bin designer has no layout on screen: only app-wide shortcuts
      // apply, so nothing (undo, delete, arrows, copy/paste…) can change a
      // layout the user can't see. The designer handles its own keys first
      // and marks them handled with preventDefault.
      if (usePrefsStore.getState().workspace === 'designer') {
        if (mod && !e.altKey && lower === 's') {
          // Normally the designer saves the bin and this never runs; it covers
          // the moment before the designer has loaded. Even in a text field:
          // never the browser's "Save page" dialog.
          e.preventDefault();
          toast.info('Use “Save bin” to keep this design', 'Saved bins stay in this browser.');
          return;
        }
        if (editable) return;
        if (mod && !e.altKey && (lower === 'e' || lower === 'o')) {
          e.preventDefault();
          return ui.openDialog(lower === 'e' ? 'export' : 'import');
        }
        if (key === '?' && !mod && !e.altKey) ui.openDialog('shortcuts');
        return;
      }

      // --- Modifier shortcuts (work everywhere except text fields for most) ---
      if (mod && !e.altKey) {
        if (lower === 'z' && !editable) {
          e.preventDefault();
          return e.shiftKey ? cmd.redo() : cmd.undo();
        }
        if (lower === 'y' && !editable) {
          e.preventDefault();
          return cmd.redo();
        }
        if (lower === 'd' && !editable) {
          e.preventDefault();
          return cmd.duplicateSelection();
        }
        if ((lower === 'c' || lower === 'x') && !editable && !hasTextSelection()) {
          // No preventDefault: the native copy/cut event still fires and mirrors
          // the bins to the system clipboard (see onCopyOrCut).
          const payload = lower === 'c' ? cmd.copySelection() : cmd.cutSelection();
          copiedByShortcut = payload !== null;
          return;
        }
        if (lower === 'v' && !editable) {
          // Prefer the native paste event (it can carry bins from another tab);
          // fall back to the internal clipboard if it doesn't arrive.
          if (pendingPaste) clearTimeout(pendingPaste);
          pendingPaste = setTimeout(() => {
            pendingPaste = null;
            cmd.paste();
          }, 80);
          return;
        }
        if (lower === 'a' && !editable) {
          e.preventDefault();
          return cmd.selectAll();
        }
        if (lower === 's') {
          e.preventDefault();
          toast.success(
            'All changes are saved automatically',
            'Use Export to download a backup file.',
          );
          return;
        }
        if (lower === 'e' && !editable) {
          e.preventDefault();
          return ui.openDialog('export');
        }
        if (lower === 'o' && !editable) {
          e.preventDefault();
          return ui.openDialog('import');
        }
        if ((key === '=' || key === '+') && !editable) {
          e.preventDefault();
          return cmd.zoomIn();
        }
        if (key === '-' && !editable) {
          e.preventDefault();
          return cmd.zoomOut();
        }
        if (key === '0' && !editable) {
          e.preventDefault();
          return cmd.resetZoom();
        }
        return;
      }

      if (editable || e.altKey) return;

      // --- Plain keys ---
      if (key === 'Escape') {
        if (ui.contextMenu) return ui.closeContextMenu();
        if (store.selection.length > 0) {
          store.clearSelection();
          return;
        }
        useViewStore.getState().clearFilter();
        return;
      }

      if (key.startsWith('Arrow') && !usesArrows(e.target)) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0;
        const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
        if (store.selection.length > 0) {
          // Try the full step; if blocked, fall back to single-cell steps.
          if (!cmd.moveSelection(dx, dy) && step > 1) {
            let moved = 0;
            while (moved < step && cmd.moveSelection(Math.sign(dx), Math.sign(dy))) moved++;
          }
        } else {
          // Nothing selected: arrows pan the canvas.
          const id = store.activeId;
          if (id) {
            const vp = getViewport(id);
            const px = 60 * step;
            useViewStore.getState().setViewport(id, {
              ...vp,
              x: vp.x - Math.sign(dx) * px,
              y: vp.y - Math.sign(dy) * px,
            });
          }
        }
        return;
      }

      if ((key === 'Delete' || key === 'Backspace') && store.selection.length > 0) {
        e.preventDefault();
        return cmd.deleteSelection();
      }

      if (e.target instanceof HTMLButtonElement && (key === ' ' || key === 'Enter')) return;

      switch (key) {
        case 'r':
        case 'R':
          return cmd.rotateSelection();
        case 'n':
        case 'N': {
          const size = usePrefsStore.getState().recentSizes[0] ?? { w: 1, d: 1 };
          cmd.addBin(size);
          return;
        }
        case '[':
        case ']': {
          const layout = getActiveLayout();
          if (!layout || store.selection.length === 0) return;
          const sel = new Set(store.selection);
          const current = layout.bins.filter((b) => sel.has(b.id));
          const maxH = Math.max(...current.map((b) => b.h));
          const next = Math.min(
            LIMITS.maxBinHeightUnits,
            Math.max(LIMITS.minBinHeightUnits, maxH + (key === ']' ? 1 : -1)),
          );
          return cmd.setHeight(store.selection, next);
        }
        case '!': // Shift+1 on US layouts
          return cmd.fitView();
        case '@': // Shift+2
          return cmd.fitSelection();
        case '+':
        case '=':
          return cmd.zoomIn();
        case '-':
        case '_':
          return cmd.zoomOut();
        case 'g':
        case 'G': {
          const prefs = usePrefsStore.getState();
          prefs.setPrefs({ showGrid: !prefs.showGrid });
          return;
        }
        case '?':
          return ui.openDialog('shortcuts');
      }
      // Shift+1 / Shift+2 on layouts where e.key isn't "!"/"@".
      if (e.shiftKey && e.code === 'Digit1') return cmd.fitView();
      if (e.shiftKey && e.code === 'Digit2') return cmd.fitSelection();
    };

    // Clipboard. Keyboard shortcuts drive the internal clipboard directly (so
    // copy/paste always works); the native clipboard events additionally
    // mirror the bins to the system clipboard, which lets users paste between
    // tabs and browser windows without any permission prompt.
    const inDesigner = () => usePrefsStore.getState().workspace === 'designer';
    const onCopyOrCut = (e: ClipboardEvent) => {
      if (inDesigner()) return;
      if (isEditableTarget(e.target) || hasTextSelection() || useUiStore.getState().dialog) return;
      const clip = useViewStore.getState().clipboard;
      if (!clip || !e.clipboardData || !copiedByShortcut) return;
      copiedByShortcut = false;
      e.clipboardData.setData('text/plain', cmd.serializeClipboard(clip.bins));
      e.preventDefault();
    };
    const onPaste = (e: ClipboardEvent) => {
      if (inDesigner()) return;
      if (isEditableTarget(e.target) || useUiStore.getState().dialog) return;
      if (pendingPaste) {
        clearTimeout(pendingPaste);
        pendingPaste = null;
      }
      e.preventDefault();
      const bins = cmd.parseClipboard(e.clipboardData?.getData('text/plain') ?? '');
      if (bins) cmd.paste({ bins });
      else cmd.paste();
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('copy', onCopyOrCut);
    document.addEventListener('cut', onCopyOrCut);
    document.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('copy', onCopyOrCut);
      document.removeEventListener('cut', onCopyOrCut);
      document.removeEventListener('paste', onPaste);
      if (pendingPaste) clearTimeout(pendingPaste);
    };
  }, []);
}
