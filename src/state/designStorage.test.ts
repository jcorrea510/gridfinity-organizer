/**
 * Saved bins in browser storage: reload, damaged data, full storage and
 * other tabs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_BIN_PARAMS } from '@/lib/bin-generator/params';
import { BACKUP_PREFIX } from '@/lib/persistence/repository';
import { reportDesignRecovery } from '@/state/app';
import {
  applyDesignsFromStorage,
  DESIGN_DRAFT_STORAGE_KEY,
  DESIGNS_STORAGE_KEY,
  startDesignSync,
  takeDesignRecoveryReport,
  useDesignStorageStatus,
  useDesignStore,
} from '@/state/designStore';
import { useToastStore } from '@/state/toastStore';
import type { BinDesign } from '@/types/design';

const s = () => useDesignStore.getState();

function design(id: string, name: string, gridX = 2): BinDesign {
  return {
    id,
    name,
    notes: '',
    color: 'neutral',
    params: { ...DEFAULT_BIN_PARAMS, gridX },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const storedDesigns = (): BinDesign[] =>
  (JSON.parse(localStorage.getItem(DESIGNS_STORAGE_KEY)!) as { designs: BinDesign[] }).designs;
const backups = () => Object.keys(localStorage).filter((k) => k.startsWith(BACKUP_PREFIX));

/** Reload the store from storage, as a page load does. */
async function reload() {
  // Forget the in-memory state without letting that reach storage.
  const kept = { ...localStorage };
  useDesignStore.setState({ designs: [] });
  s().newDraft();
  localStorage.clear();
  for (const [k, v] of Object.entries(kept)) localStorage.setItem(k, v);
  await useDesignStore.persist.rehydrate();
}

function quotaError() {
  return new DOMException('The quota has been exceeded.', 'QuotaExceededError');
}

beforeEach(() => {
  localStorage.clear();
  useDesignStore.setState({ designs: [] });
  s().newDraft();
  takeDesignRecoveryReport();
  useToastStore.setState({ toasts: [] });
  useDesignStorageStatus.setState({ error: null });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('saving and reloading', () => {
  it('restores saved bins and the draft after a reload', async () => {
    s().setDraftDetails({ name: 'Bits', color: 'blue' });
    s().setDraftParams({ gridX: 3, compartmentsX: 3 });
    const saved = s().saveDraft()!;
    s().setDraftDetails({ notes: 'work in progress' });

    await reload();

    expect(s().designs).toEqual([saved]);
    expect(s().draft).toMatchObject({
      designId: saved.id,
      name: 'Bits',
      notes: 'work in progress',
    });
    expect(s().draft.params.compartmentsX).toBe(3);
    expect(takeDesignRecoveryReport()).toEqual([]);
  });

  it('starts empty when nothing is stored', async () => {
    await reload();
    expect(s().designs).toEqual([]);
    expect(s().draft.designId).toBeNull();
  });

  it('only writes what changed', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem');
    s().setDraftParams({ gridX: 4 });
    expect(spy.mock.calls.map((c) => c[0])).toEqual([DESIGN_DRAFT_STORAGE_KEY]);
  });
});

describe('damaged storage', () => {
  it('backs up unreadable saved bins once and starts empty', async () => {
    localStorage.setItem(DESIGNS_STORAGE_KEY, '{"designs": [ oops');
    await reload();

    expect(s().designs).toEqual([]);
    expect(backups()).toHaveLength(1);
    expect(localStorage.getItem(backups()[0]!)).toBe('{"designs": [ oops');
    expect(backups()[0]).toMatch(/:designs$/);
    const report = takeDesignRecoveryReport();
    expect(report).toHaveLength(1);
    expect(report[0]!.reason).toMatch(/could not be read.*backed up/);

    // The damaged value is replaced, so the next load neither warns nor backs up again.
    expect(storedDesigns()).toEqual([]);
    await reload();
    expect(backups()).toHaveLength(1);
    expect(takeDesignRecoveryReport()).toEqual([]);
  });

  it('is reported once at startup', async () => {
    localStorage.setItem(DESIGNS_STORAGE_KEY, 'damaged');
    await reload();
    reportDesignRecovery();
    expect(useToastStore.getState().toasts).toHaveLength(1);
    expect(useToastStore.getState().toasts[0]).toMatchObject({
      tone: 'warning',
      title: 'Some saved bins could not be restored',
    });
    reportDesignRecovery();
    expect(useToastStore.getState().toasts).toHaveLength(1);
  });

  it('keeps the good entries of a partly damaged list', async () => {
    const good = design('design_good', 'Good');
    localStorage.setItem(
      DESIGNS_STORAGE_KEY,
      JSON.stringify({ version: 1, designs: [good, 'junk', { name: 'no params' }, good] }),
    );
    await reload();

    expect(s().designs.map((d) => d.id)).toEqual(['design_good']);
    expect(takeDesignRecoveryReport()[0]!.reason).toMatch(/^3 saved bins were damaged/);
    expect(backups()).toHaveLength(1);
    expect(storedDesigns().map((d) => d.id)).toEqual(['design_good']);
  });

  it('does not overwrite damaged data it could not back up', async () => {
    localStorage.setItem(DESIGNS_STORAGE_KEY, 'not json');
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k, v) {
      if (k.startsWith(BACKUP_PREFIX)) throw quotaError();
      real.call(this, k, v);
    });
    await reload();
    expect(localStorage.getItem(DESIGNS_STORAGE_KEY)).toBe('not json');
    expect(takeDesignRecoveryReport()[0]!.reason).toMatch(/could not be backed up/);
  });

  it('backs up an unreadable draft and starts a fresh one', async () => {
    const kept = design('design_kept', 'Kept');
    localStorage.setItem(DESIGNS_STORAGE_KEY, JSON.stringify({ version: 1, designs: [kept] }));
    localStorage.setItem(DESIGN_DRAFT_STORAGE_KEY, '{{{');
    await reload();
    expect(s().designs).toEqual([kept]);
    expect(s().draft.designId).toBeNull();
    expect(backups()).toHaveLength(1);
    expect(backups()[0]).toMatch(/:design-draft$/);
    expect(takeDesignRecoveryReport()).toHaveLength(1);
  });

  it('repairs a draft with bad values without a warning', async () => {
    localStorage.setItem(
      DESIGN_DRAFT_STORAGE_KEY,
      JSON.stringify({ params: { gridX: 999 }, name: 7, color: 'plaid', designId: 3 }),
    );
    await reload();
    expect(s().draft).toMatchObject({ name: '', color: 'neutral', designId: null });
    expect(s().draft.params.gridX).toBe(20);
    expect(takeDesignRecoveryReport()).toEqual([]);
  });
});

describe('full storage', () => {
  it('keeps unsaved bins in memory, reports once, and retries on the next change', () => {
    const real = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      k,
      v,
    ) {
      if (k === DESIGNS_STORAGE_KEY) throw quotaError();
      real.call(this, k, v);
    });

    s().setDraftDetails({ name: 'First' });
    const a = s().saveDraft()!;
    s().newDraft();
    s().setDraftDetails({ name: 'Second' });
    s().saveDraft();

    expect(s().designs).toHaveLength(2);
    expect(storedDesigns()).toEqual([]);
    expect(useDesignStorageStatus.getState().error).toMatch(/storage is full/);
    const errors = useToastStore.getState().toasts.filter((t) => t.tone === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0]!.title).toBe('Saved bins could not be stored');

    // Space freed: the next change stores everything.
    spy.mockRestore();
    s().setDraftDetails({ notes: 'x' });
    expect(storedDesigns().map((d) => d.name)).toEqual(['Second', a.name]);
    expect(useDesignStorageStatus.getState().error).toBeNull();
  });

  it('never throws when storage refuses every write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(() => {
      s().setDraftParams({ gridX: 3 });
      s().saveDraft();
    }).not.toThrow();
    expect(s().designs).toHaveLength(1);
    expect(useDesignStorageStatus.getState().error).toMatch(/refused/);
  });
});

describe('other tabs', () => {
  it('takes saved bins from another tab without touching this tab’s draft', () => {
    const stop = startDesignSync();
    try {
      s().setDraftDetails({ name: 'Mine, unsaved' });
      // The other tab saved a bin (and its own draft).
      const theirs = [design('design_theirs', 'Theirs')];
      const value = JSON.stringify({ version: 1, designs: theirs });
      localStorage.setItem(DESIGNS_STORAGE_KEY, value);
      localStorage.setItem(DESIGN_DRAFT_STORAGE_KEY, '{"name":"their draft"}');
      const spy = vi.spyOn(Storage.prototype, 'setItem');

      window.dispatchEvent(
        new StorageEvent('storage', { key: DESIGNS_STORAGE_KEY, newValue: value }),
      );

      expect(s().designs).toEqual(theirs);
      expect(s().draft.name).toBe('Mine, unsaved');
      // Nothing is written back, so the other tab's draft survives.
      expect(spy).not.toHaveBeenCalled();
      expect(localStorage.getItem(DESIGN_DRAFT_STORAGE_KEY)).toBe('{"name":"their draft"}');

      // This tab's own next draft edit is still stored.
      s().setDraftDetails({ name: 'Mine, edited' });
      expect(JSON.parse(localStorage.getItem(DESIGN_DRAFT_STORAGE_KEY)!).name).toBe('Mine, edited');
      // …without rewriting the designs it just received.
      expect(spy.mock.calls.map((c) => c[0])).toEqual([DESIGN_DRAFT_STORAGE_KEY]);
    } finally {
      stop();
    }
  });

  it('ignores other keys, unreadable values, and handles removal', () => {
    const stop = startDesignSync();
    try {
      useDesignStore.setState({ designs: [design('design_a', 'A')] });
      window.dispatchEvent(
        new StorageEvent('storage', { key: DESIGN_DRAFT_STORAGE_KEY, newValue: '{}' }),
      );
      window.dispatchEvent(
        new StorageEvent('storage', { key: DESIGNS_STORAGE_KEY, newValue: 'garbage' }),
      );
      expect(s().designs.map((d) => d.id)).toEqual(['design_a']);
      // All app data was reset in another tab.
      window.dispatchEvent(
        new StorageEvent('storage', { key: DESIGNS_STORAGE_KEY, newValue: null }),
      );
      expect(s().designs).toEqual([]);
    } finally {
      stop();
    }
  });

  it('keeps bins this tab could not store yet', () => {
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k, v) {
      if (k === DESIGNS_STORAGE_KEY) throw quotaError();
      real.call(this, k, v);
    });
    s().setDraftDetails({ name: 'Unstored' });
    const mine = s().saveDraft()!;
    applyDesignsFromStorage(JSON.stringify({ designs: [design('design_theirs', 'Theirs')] }));
    expect(s().designs.map((d) => d.id)).toEqual([mine.id, 'design_theirs']);
  });

  it('listens once however many times sync is started', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const stopA = startDesignSync();
    const stopB = startDesignSync();
    expect(add.mock.calls.filter((c) => c[0] === 'storage')).toHaveLength(1);
    stopA();
    stopA();
    expect(remove.mock.calls.filter((c) => c[0] === 'storage')).toHaveLength(0);
    stopB();
    expect(remove.mock.calls.filter((c) => c[0] === 'storage')).toHaveLength(1);
  });

  it('brings back a bin deleted in another tab when its draft is saved', () => {
    s().setDraftDetails({ name: 'Shared' });
    const saved = s().saveDraft()!;
    applyDesignsFromStorage(JSON.stringify({ version: 1, designs: [] }));
    expect(s().designs).toEqual([]);
    const again = s().saveDraft()!;
    expect(again.id).toBe(saved.id);
    expect(s().designs.map((d) => d.id)).toEqual([saved.id]);
  });
});
