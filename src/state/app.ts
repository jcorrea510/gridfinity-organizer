/**
 * Application wiring: the repository instance, startup and full reset.
 *
 * To move storage to a backend, construct a different `LayoutRepository` here —
 * nothing else in the app needs to change.
 */
import {
  browserStorage,
  LocalLayoutRepository,
  type LayoutRepository,
} from '@/lib/persistence/repository';
import { type Autosave, loadIntoStore, startAutosave } from '@/state/persistence';
import { PREFS_STORAGE_KEY, usePrefsStore } from '@/state/prefsStore';

export const repository: LayoutRepository = new LocalLayoutRepository(browserStorage());

let autosave: Autosave | null = null;

export async function bootstrap(): Promise<void> {
  await loadIntoStore(repository);
  autosave?.stop(false);
  autosave = startAutosave(repository);
}

/** Erase every layout and preference stored by the app, then reload. */
export async function resetApplicationData(): Promise<void> {
  autosave?.stop(false);
  autosave = null;
  await repository.clear();
  try {
    usePrefsStore.persist.clearStorage();
    globalThis.localStorage?.removeItem(PREFS_STORAGE_KEY);
  } catch {
    // ignore — storage may be unavailable
  }
  window.location.reload();
}
