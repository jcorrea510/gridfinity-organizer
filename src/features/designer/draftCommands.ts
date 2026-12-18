/**
 * Designer actions with their user feedback (toasts, confirmations), shared by
 * the buttons, menus and keyboard shortcuts of the designer screen.
 */
import type { BinParams } from '@/lib/bin-generator/params';
import { placeDesign } from '@/features/designer/designActions';
import { setWorkspace } from '@/state/commands';
import {
  designDisplayName,
  hasUnsavedDraftWork,
  isDraftDirty,
  useDesignStore,
  type DesignState,
} from '@/state/designStore';
import { getActiveLayout } from '@/state/layoutStore';
import { announce, toast } from '@/state/toastStore';
import { confirmAction } from '@/state/uiStore';
import type { BinDesign } from '@/types/design';

/** The saved design the draft edits, if it still exists. */
export function linkedDesign(s: DesignState): BinDesign | null {
  const id = s.draft.designId;
  return id ? (s.designs.find((d) => d.id === id) ?? null) : null;
}

/** Run `go` now, or after the user agrees to drop the draft's unsaved work. */
export function confirmDiscardDraft(go: () => void): void {
  const s = useDesignStore.getState();
  if (!hasUnsavedDraftWork(s)) {
    go();
    return;
  }
  const current = linkedDesign(s);
  confirmAction(
    current
      ? {
          title: 'Discard unsaved changes?',
          description: `Your changes to “${designDisplayName(current)}” haven’t been saved.`,
          confirmLabel: 'Discard changes',
          tone: 'danger',
          onConfirm: go,
        }
      : {
          title: 'Discard the bin you’re designing?',
          description: 'It hasn’t been saved. Save it first if you want to keep it in My bins.',
          confirmLabel: 'Discard bin',
          tone: 'danger',
          onConfirm: go,
        },
  );
}

/**
 * Save the draft (updating the design it edits, or adding a new one) and say
 * so. Returns the saved design, or null when nothing was saved.
 */
export function saveDraftWithFeedback(): BinDesign | null {
  const s = useDesignStore.getState();
  const existing = linkedDesign(s);
  if (existing && !isDraftDirty(s)) {
    announce(`“${designDisplayName(existing)}” has no unsaved changes.`);
    return existing;
  }
  // Null when the list is full; the store has said so.
  const d = s.saveDraft();
  if (!d) return null;
  if (existing) toast.success(`Saved “${designDisplayName(d)}”`);
  else {
    toast.success(
      `“${designDisplayName(d)}” added to My bins`,
      'Saved bins also appear in the Library, ready to place in a layout.',
    );
  }
  return d;
}

/** Save the draft as another design, leaving the one it edits unchanged. */
export function saveDraftAsNewWithFeedback(): BinDesign | null {
  const d = useDesignStore.getState().saveDraftAsNew();
  if (!d) return null;
  toast.success(`Saved “${designDisplayName(d)}” as a new bin`);
  return d;
}

/** Duplicate a saved design and offer to open the copy. */
export function duplicateWithFeedback(id: string): BinDesign | null {
  const copy = useDesignStore.getState().duplicateDesign(id);
  if (!copy) return null;
  toast.success(`Added “${designDisplayName(copy)}”`, undefined, {
    label: 'Open',
    onClick: () => openDesignGuarded(copy.id),
  });
  return copy;
}

/** Open a saved design, asking first if the draft has unsaved work. */
export function openDesignGuarded(id: string): void {
  if (useDesignStore.getState().draft.designId === id) return;
  confirmDiscardDraft(() => {
    if (!useDesignStore.getState().openDesign(id)) {
      toast.warning('That bin was deleted');
    }
  });
}

/** Start a new draft (optionally from preset params), asking first if needed. */
export function newDraftGuarded(params?: Partial<BinParams>): void {
  confirmDiscardDraft(() => useDesignStore.getState().newDraft(params));
}

/** Throw away the draft's changes and go back to the saved design. */
export function revertDraft(): void {
  const current = linkedDesign(useDesignStore.getState());
  if (!current) return;
  confirmAction({
    title: 'Revert to the saved bin?',
    description: `Your changes to “${designDisplayName(current)}” will be lost.`,
    confirmLabel: 'Revert',
    tone: 'danger',
    onConfirm: () => {
      useDesignStore.getState().openDesign(current.id);
      announce(`Reverted to the saved “${designDisplayName(current)}”.`);
    },
  });
}

/**
 * Delete a saved design with an Undo toast. Undo also re-links the draft
 * when the deleted design was the one open in the designer.
 */
export function deleteWithUndo(design: BinDesign): void {
  const store = useDesignStore.getState();
  const index = store.designs.findIndex((d) => d.id === design.id);
  if (index === -1) return;
  const wasOpen = store.draft.designId === design.id;
  store.deleteDesign(design.id);
  toast.info(
    `Deleted “${designDisplayName(design)}”`,
    'Bins already placed in layouts stay where they are.',
    {
      label: 'Undo',
      onClick: () => {
        if (!useDesignStore.getState().restoreDesign(design, index)) return;
        const s = useDesignStore.getState();
        if (wasOpen && s.draft.designId === null && s.designs.some((d) => d.id === design.id)) {
          useDesignStore.setState({ draft: { ...s.draft, designId: design.id } });
        }
        announce(`Restored “${designDisplayName(design)}”.`);
      },
    },
  );
}

/**
 * Switch to the drawer layout and add a saved design to it. The layout view
 * has to be on screen to find a free spot, hence the frame delay.
 */
export function placeInLayout(design: BinDesign): void {
  const layout = getActiveLayout();
  if (!layout) {
    toast.warning('Open a layout first', 'Create or open a drawer layout to place bins in.');
    return;
  }
  setWorkspace('layout');
  requestAnimationFrame(() => {
    if (placeDesign(design)) {
      toast.success(`Placed “${designDisplayName(design)}”`, `In ${layout.name}.`);
    }
  });
}

/** Save the draft if needed, then place it in the active layout. */
export function saveAndPlaceDraft(): void {
  const s = useDesignStore.getState();
  const existing = linkedDesign(s);
  const design = existing && !isDraftDirty(s) ? existing : saveDraftWithFeedback();
  if (design) placeInLayout(design);
}
