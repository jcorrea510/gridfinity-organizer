/**
 * Automatic persistence: loads layouts at startup and saves every change
 * (debounced) through a `LayoutRepository`. Only layouts whose object
 * identity changed are written, so editing one layout never rewrites others.
 */
import { create } from 'zustand';
import {
  type LayoutRepository,
  STORAGE_PREFIX,
  StorageWriteError,
} from '@/lib/persistence/repository';
import { useLayoutStore } from '@/state/layoutStore';
import { toast } from '@/state/toastStore';
import type { Layout } from '@/types/layout';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface SaveState {
  status: SaveStatus;
  lastSavedAt: number | null;
  error: string | null;
}

export const useSaveStatus = create<SaveState>()(() => ({
  status: 'idle',
  lastSavedAt: null,
  error: null,
}));

const SAVE_DELAY_MS = 300;

export async function loadIntoStore(repo: LayoutRepository): Promise<void> {
  try {
    const result = await repo.load();
    useLayoutStore.getState().hydrate(result);
    if (result.recovered.length > 0) {
      toast.warning(
        'Some saved data could not be restored',
        `${result.recovered.length} damaged entr${result.recovered.length === 1 ? 'y was' : 'ies were'} skipped and backed up in browser storage.`,
      );
    }
  } catch (e) {
    console.error('Failed to load layouts', e);
    useLayoutStore.getState().hydrate({ layouts: [], activeId: null });
    toast.error('Saved layouts could not be loaded', 'Starting with a fresh layout.');
  }
}

export interface Autosave {
  /** Write pending changes immediately. */
  flush(): Promise<void>;
  /** Stop saving. Pending changes are written first unless `flush` is false. */
  stop(flush?: boolean): void;
}

/** Subscribe to the document store and save changes (debounced). */
export function startAutosave(repo: LayoutRepository): Autosave {
  // Start from an empty "saved" snapshot so the first flush writes the index
  // and any layout created or repaired while loading (e.g. the first-run
  // layout, or one fixed up by validation).
  let saved = new Map<string, Layout>();
  let savedOrder: readonly string[] | null = null;
  let savedActive: string | null | undefined = undefined;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastErrorShownAt = 0;

  const flush = async () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    const state = useLayoutStore.getState();
    if (!state.hydrated) return;
    const writes: Promise<void>[] = [];
    const next = new Map<string, Layout>();
    for (const id of state.order) {
      const layout = state.layouts[id];
      if (!layout) continue;
      next.set(id, layout);
      if (saved.get(id) !== layout) writes.push(repo.saveLayout(layout));
    }
    for (const id of saved.keys()) {
      if (!next.has(id)) writes.push(repo.deleteLayout(id));
    }
    if (state.order !== savedOrder || state.activeId !== savedActive) {
      writes.push(repo.saveIndex(state.order, state.activeId));
    }
    if (writes.length === 0) return;
    useSaveStatus.setState({ status: 'saving' });
    try {
      await Promise.all(writes);
      saved = next;
      savedOrder = state.order;
      savedActive = state.activeId;
      useSaveStatus.setState({ status: 'saved', lastSavedAt: Date.now(), error: null });
    } catch (e) {
      const message =
        e instanceof StorageWriteError ? e.message : 'Changes could not be saved in this browser.';
      useSaveStatus.setState({ status: 'error', error: message });
      // Avoid a toast storm while the user keeps editing.
      if (Date.now() - lastErrorShownAt > 15_000) {
        lastErrorShownAt = Date.now();
        toast.error('Autosave failed', `${message} Export your layouts to keep a copy.`);
      }
    }
  };

  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  const unsubscribe = useLayoutStore.subscribe((state, prev) => {
    if (
      state.layouts !== prev.layouts ||
      state.order !== prev.order ||
      state.activeId !== prev.activeId
    ) {
      schedule();
    }
  });

  // Initial write (see above).
  schedule();

  const onHide = () => {
    if (document.visibilityState === 'hidden') void flush();
  };
  const onPageHide = () => void flush();
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onPageHide);

  // Another tab edited the same storage: offer to reload rather than silently
  // overwriting each other's work.
  let notifiedOtherTab = false;
  const onStorage = (e: StorageEvent) => {
    if (!e.key || !e.key.startsWith(STORAGE_PREFIX)) return;
    // Preferences and saved bin designs sync on their own.
    if (e.key.endsWith('prefs') || e.key.endsWith('designs') || e.key.endsWith('design-draft'))
      return;
    if (notifiedOtherTab) return;
    notifiedOtherTab = true;
    toast.warning('Layouts changed in another tab', 'Reload to see the latest version.', {
      label: 'Reload',
      onClick: () => window.location.reload(),
    });
  };
  window.addEventListener('storage', onStorage);

  return {
    flush,
    stop(shouldFlush = true) {
      if (shouldFlush) void flush();
      else if (timer) clearTimeout(timer);
      unsubscribe();
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('storage', onStorage);
    },
  };
}
