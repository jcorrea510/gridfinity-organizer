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
import { startDesignSync, takeDesignRecoveryReport, useDesignStore } from '@/state/designStore';
import { type Autosave, loadIntoStore, startAutosave } from '@/state/persistence';
import { PREFS_STORAGE_KEY, usePrefsStore } from '@/state/prefsStore';
import { toast } from '@/state/toastStore';

export const repository: LayoutRepository = new LocalLayoutRepository(browserStorage());

let autosave: Autosave | null = null;
let stopDesignSync: (() => void) | null = null;

/** Warn once about saved bins that were damaged in storage (and backed up). */
export function reportDesignRecovery(): void {
  const recovered = takeDesignRecoveryReport();
  if (recovered.length === 0) return;
  toast.warning('Some saved bins could not be restored', recovered.map((r) => r.reason).join(' '));
}

export async function bootstrap(): Promise<void> {
  await loadIntoStore(repository);
  autosave?.stop(false);
  autosave = startAutosave(repository);
  // Saved bins load with their store; keep them in step with other tabs from
  // the start, whichever workspace is open, so this tab never writes a stale list.
  stopDesignSync ??= startDesignSync();
  reportDesignRecovery();
}

/** Erase every layout, saved bin and preference stored by the app, then reload. */
export async function resetApplicationData(): Promise<void> {
  autosave?.stop(false);
  autosave = null;
  stopDesignSync?.();
  stopDesignSync = null;
  await repository.clear();
  try {
    useDesignStore.persist.clearStorage();
    usePrefsStore.persist.clearStorage();
    globalThis.localStorage?.removeItem(PREFS_STORAGE_KEY);
  } catch {
    // ignore — storage may be unavailable
  }
  window.location.reload();
}
