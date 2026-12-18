/**
 * Saved bin designs and the bin designer's working draft.
 *
 * Designs persist in this browser (`gfo:v1:designs`) and are included in the
 * layout export file, so they can be backed up and moved between devices.
 * The draft persists too (`gfo:v1:design-draft`), so a half-finished design
 * survives a reload.
 *
 * Storage is defensive, like the layouts' (`src/lib/persistence`):
 *  - each key is written only when this tab changed it, so taking another
 *    tab's designs (see `startDesignSync`) never rewrites that tab's draft;
 *  - a refused write (storage full) keeps everything in memory, says so once
 *    and is retried on the next change;
 *  - damaged stored data is backed up under `gfo:v1:backup:…` and skipped;
 *  - at most `MAX_DESIGNS` designs: adding more is refused with a message,
 *    and existing designs are never dropped to make room.
 */
import { create } from 'zustand';
import { persist, type PersistStorage, type StorageValue } from 'zustand/middleware';
import { LIMITS } from '@/config/gridfinity';
import { isBinColorId } from '@/config/palette';
import {
  DEFAULT_BIN_PARAMS,
  describeBinParams,
  sameBinParams,
  sanitizeBinParams,
  type BinParams,
} from '@/lib/bin-generator/params';
import { DESIGN_PRESETS } from '@/lib/bin-generator/presets';
import { MAX_DESIGNS, parseDesign, parseDesignList, parseDesigns } from '@/lib/persistence/designs';
import {
  backupKey,
  isQuotaError,
  type RecoveredEntry,
  STORAGE_PREFIX,
} from '@/lib/persistence/repository';
import { isRecord } from '@/lib/persistence/validate';
import { createId } from '@/lib/utils/id';
import { toast } from '@/state/toastStore';
import type { BinDesign } from '@/types/design';
import type { BinColorId } from '@/types/layout';

export const DESIGNS_STORAGE_KEY = `${STORAGE_PREFIX}designs`;
/** The draft lives under its own key: syncing designs between tabs never touches it. */
export const DESIGN_DRAFT_STORAGE_KEY = `${STORAGE_PREFIX}design-draft`;

export interface DesignDraft {
  params: BinParams;
  name: string;
  notes: string;
  color: BinColorId;
  /** The saved design this draft edits, or null for a new, unsaved design. */
  designId: string | null;
}

export interface DesignState {
  /** Saved designs, newest first. */
  designs: BinDesign[];
  draft: DesignDraft;
}

export interface DesignActions {
  setDraftParams(patch: Partial<BinParams>): void;
  setDraftDetails(patch: Partial<Pick<DesignDraft, 'name' | 'notes' | 'color'>>): void;
  /** Start a fresh design (optionally from given params). */
  newDraft(params?: Partial<BinParams>): void;
  /** Open a saved design for editing. Returns false if it no longer exists. */
  openDesign(id: string): boolean;
  /**
   * Save the draft: updates the design it came from, or creates a new one.
   * Returns null (after telling the user) when `MAX_DESIGNS` is reached.
   */
  saveDraft(): BinDesign | null;
  /** Save the draft as a new design, keeping the original untouched. Null when full. */
  saveDraftAsNew(): BinDesign | null;
  renameDesign(id: string, name: string): void;
  /** Copy a design next to the original. Null when it is gone or the limit is reached. */
  duplicateDesign(id: string): BinDesign | null;
  deleteDesign(id: string): void;
  /** Restore a deleted design (undo). Returns false when it could not be restored. */
  restoreDesign(design: BinDesign, index: number): boolean;
  /**
   * Merge imported designs. Designs already here (same content) are reused;
   * an id clash with different content gets a new id. `idMap` maps each
   * imported id to the id it has here, so bins can be re-pointed. Designs
   * that don't fit under `MAX_DESIGNS` are left out of `idMap` and counted
   * in `rejected`; existing designs are never dropped to make room.
   */
  importDesigns(list: readonly BinDesign[]): DesignImportResult;
}

export interface DesignImportResult {
  /** Designs added to the list. */
  added: number;
  /** Designs that were already here (same content) and are reused. */
  skipped: number;
  /** Designs left out because the list is full. */
  rejected: number;
  idMap: Record<string, string>;
}

const NAME_MAX = LIMITS.maxNameLength;

function freshDraft(params?: Partial<BinParams>): DesignDraft {
  return {
    params: sanitizeBinParams({ ...DEFAULT_BIN_PARAMS, ...params }),
    name: '',
    notes: '',
    color: 'neutral',
    designId: null,
  };
}

/** A design name, falling back to a description of its size. */
export function designDisplayName(d: { name: string; params: BinParams }): string {
  return d.name.trim() || describeBinParams(d.params);
}

/** Parameter sets a new draft starts from: the default bin and each preset. */
const STARTING_POINTS: readonly BinParams[] = [
  sanitizeBinParams(DEFAULT_BIN_PARAMS),
  ...DESIGN_PRESETS.map((p) => sanitizeBinParams({ ...DEFAULT_BIN_PARAMS, ...p.params })),
];

/**
 * True when replacing the draft would lose work: unsaved changes to a saved
 * design, or a new bin that differs from a plain starting point.
 */
export function hasUnsavedDraftWork(state: DesignState): boolean {
  const { draft } = state;
  if (draft.designId && state.designs.some((d) => d.id === draft.designId)) {
    return isDraftDirty(state);
  }
  if (draft.name.trim() || draft.notes.trim() || draft.color !== 'neutral') return true;
  return !STARTING_POINTS.some((p) => sameBinParams(p, draft.params));
}

/** True when the draft differs from the saved design it edits (or is unsaved). */
export function isDraftDirty(state: DesignState): boolean {
  const { draft } = state;
  if (!draft.designId) return true;
  const saved = state.designs.find((d) => d.id === draft.designId);
  if (!saved) return true;
  return (
    saved.name !== draft.name.trim() ||
    saved.notes !== draft.notes ||
    saved.color !== draft.color ||
    !sameBinParams(saved.params, draft.params)
  );
}

function sanitizeDraft(raw: unknown): DesignDraft {
  if (!isRecord(raw)) return freshDraft();
  return {
    params: sanitizeBinParams(raw.params),
    name: typeof raw.name === 'string' ? raw.name.slice(0, NAME_MAX) : '',
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, LIMITS.maxTextLength) : '',
    color: isBinColorId(raw.color) ? raw.color : 'neutral',
    designId: typeof raw.designId === 'string' ? raw.designId : null,
  };
}

function sameContent(a: BinDesign, b: BinDesign): boolean {
  return (
    a.name === b.name &&
    a.notes === b.notes &&
    a.color === b.color &&
    sameBinParams(a.params, b.params)
  );
}

type Persisted = Pick<DesignState, 'designs' | 'draft'>;

/* -------------------------------------------------------------------------- */
/* Storage                                                                    */
/* -------------------------------------------------------------------------- */

/** Whether the last write of designs or the draft failed (e.g. storage full). */
export const useDesignStorageStatus = create<{ error: string | null }>()(() => ({ error: null }));

/**
 * What this tab last wrote (or loaded) under each key. Only values that
 * changed in this tab are written, so a tab never overwrites another tab's
 * draft (or designs) with a stale copy. A failed write leaves the old value
 * here, so the next change retries it.
 */
const written: { designs: unknown; draft: unknown } = { designs: undefined, draft: undefined };
const failing = new Set<string>();
let lastErrorToastAt = 0;
/** Damaged entries found while loading, reported once by the app at startup. */
let recoveredOnLoad: RecoveredEntry[] = [];

function localStore(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readRaw(key: string): string | null {
  try {
    return localStore()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

const UNREADABLE = Symbol('unreadable');

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return UNREADABLE;
  }
}

/** Write `value` (only when it differs). Returns false when the browser refused. */
function write(key: string, value: string): boolean {
  const ls = localStore();
  // No storage at all (disabled): designs live in memory, like layouts do.
  if (!ls) return true;
  try {
    if (ls.getItem(key) !== value) ls.setItem(key, value);
    failing.delete(key);
    if (failing.size === 0 && useDesignStorageStatus.getState().error !== null) {
      useDesignStorageStatus.setState({ error: null });
    }
    return true;
  } catch (e) {
    failing.add(key);
    const message = isQuotaError(e)
      ? 'Browser storage is full, so saved bins and the bin you are designing can’t be stored.'
      : 'Your browser refused to store saved bins.';
    useDesignStorageStatus.setState({ error: message });
    // Avoid a toast storm while the user keeps dragging sliders.
    if (Date.now() - lastErrorToastAt > 15_000) {
      lastErrorToastAt = Date.now();
      toast.error(
        'Saved bins could not be stored',
        `${message} They are kept until you close this tab: export your layouts to keep a copy.`,
      );
    }
    return false;
  }
}

/** Keep a raw copy of a damaged entry. Returns false if even that failed. */
function backup(key: string, raw: string): boolean {
  try {
    localStore()?.setItem(backupKey(key), raw);
    return true;
  } catch {
    return false;
  }
}

const backupNote = (ok: boolean) =>
  ok ? ' The original was backed up in browser storage.' : ' It could not be backed up.';

function designsFile(designs: readonly BinDesign[]): string {
  return JSON.stringify({ version: 1, designs });
}

/** Read designs from storage, backing up (then cleaning) anything damaged. */
function loadDesigns(): BinDesign[] | null {
  const raw = readRaw(DESIGNS_STORAGE_KEY);
  if (raw === null) return null;
  const data = parseJson(raw);
  const list = isRecord(data) ? parseDesignList(data.designs) : null;
  if (list && list.issues.length === 0) return list.designs;
  const designs = list?.designs ?? [];
  const skipped = list ? list.issues.length : 1;
  const backedUp = backup(DESIGNS_STORAGE_KEY, raw);
  recoveredOnLoad.push({
    key: DESIGNS_STORAGE_KEY,
    reason:
      (list
        ? `${skipped} saved ${skipped === 1 ? 'bin was' : 'bins were'} damaged and skipped.`
        : 'Saved bins could not be read.') + backupNote(backedUp),
  });
  // Rewrite the clean list only once the original is safely backed up, so a
  // reload doesn't back it up again and nothing is lost if the backup fails.
  if (backedUp) write(DESIGNS_STORAGE_KEY, designsFile(designs));
  return designs;
}

function loadDraft(): DesignDraft | null {
  const raw = readRaw(DESIGN_DRAFT_STORAGE_KEY);
  if (raw === null) return null;
  const data = parseJson(raw);
  if (isRecord(data)) return sanitizeDraft(data);
  const backedUp = backup(DESIGN_DRAFT_STORAGE_KEY, raw);
  recoveredOnLoad.push({
    key: DESIGN_DRAFT_STORAGE_KEY,
    reason: `The bin you were designing could not be read.${backupNote(backedUp)}`,
  });
  if (backedUp) safeRemove(DESIGN_DRAFT_STORAGE_KEY);
  return null;
}

function safeRemove(key: string): void {
  try {
    localStore()?.removeItem(key);
  } catch {
    // ignore
  }
}

/** Designs and the draft are stored under separate keys (see above). */
const splitStorage: PersistStorage<Persisted> = {
  getItem: () => {
    const designs = loadDesigns();
    const draft = loadDraft();
    if (designs === null && draft === null) return null;
    return { state: { designs: designs ?? [], draft: draft ?? freshDraft() }, version: 1 };
  },
  setItem: (_name, value: StorageValue<Persisted>) => {
    const { designs, draft } = value.state;
    if (designs !== written.designs && write(DESIGNS_STORAGE_KEY, designsFile(designs))) {
      written.designs = designs;
    }
    if (draft !== written.draft && write(DESIGN_DRAFT_STORAGE_KEY, JSON.stringify(draft))) {
      written.draft = draft;
    }
  },
  removeItem: () => {
    safeRemove(DESIGNS_STORAGE_KEY);
    safeRemove(DESIGN_DRAFT_STORAGE_KEY);
    written.designs = undefined;
    written.draft = undefined;
  },
};

/**
 * Damaged saved bins found when this tab loaded (they were backed up under
 * `gfo:v1:backup:…`). Returns them once, for the startup warning.
 */
export function takeDesignRecoveryReport(): RecoveredEntry[] {
  const out = recoveredOnLoad;
  recoveredOnLoad = [];
  return out;
}

const fullMessage = () =>
  toast.warning(
    `You can keep up to ${MAX_DESIGNS} saved bins`,
    'Delete saved bins you no longer need to make room.',
  );

export const useDesignStore = create<DesignState & DesignActions>()(
  persist(
    (set, get) => {
      const create = (draft: DesignDraft, id = createId('design_')): BinDesign => {
        const now = new Date().toISOString();
        return {
          id,
          name: draft.name.trim().slice(0, NAME_MAX),
          notes: draft.notes,
          color: draft.color,
          params: sanitizeBinParams(draft.params),
          createdAt: now,
          updatedAt: now,
        };
      };
      const isFull = () => get().designs.length >= MAX_DESIGNS;
      const addNew = (draft: DesignDraft, id?: string): BinDesign | null => {
        if (isFull()) {
          fullMessage();
          return null;
        }
        const design = create(draft, id);
        set((s) => ({
          designs: [design, ...s.designs],
          draft: { ...s.draft, name: design.name, designId: design.id },
        }));
        return design;
      };
      return {
        designs: [],
        draft: freshDraft(),

        setDraftParams(patch) {
          set((s) => ({
            draft: { ...s.draft, params: sanitizeBinParams({ ...s.draft.params, ...patch }) },
          }));
        },
        setDraftDetails(patch) {
          set((s) => ({
            draft: {
              ...s.draft,
              ...(patch.name !== undefined ? { name: patch.name.slice(0, NAME_MAX) } : {}),
              ...(patch.notes !== undefined
                ? { notes: patch.notes.slice(0, LIMITS.maxTextLength) }
                : {}),
              ...(patch.color !== undefined && isBinColorId(patch.color)
                ? { color: patch.color }
                : {}),
            },
          }));
        },
        newDraft(params) {
          set({ draft: freshDraft(params) });
        },
        openDesign(id) {
          const d = get().designs.find((x) => x.id === id);
          if (!d) return false;
          set({
            draft: {
              params: { ...d.params },
              name: d.name,
              notes: d.notes,
              color: d.color,
              designId: d.id,
            },
          });
          return true;
        },
        saveDraft() {
          const { draft, designs } = get();
          const existing = draft.designId ? designs.find((d) => d.id === draft.designId) : null;
          // A design deleted in another tab comes back under its own id, so
          // bins placed from it point at it again.
          if (!existing) return addNew(draft, draft.designId ?? undefined);
          const updated: BinDesign = {
            ...existing,
            name: draft.name.trim().slice(0, NAME_MAX),
            notes: draft.notes,
            color: draft.color,
            params: sanitizeBinParams(draft.params),
            updatedAt: new Date().toISOString(),
          };
          set((s) => ({
            designs: [updated, ...s.designs.filter((d) => d.id !== updated.id)],
            draft: { ...s.draft, name: updated.name },
          }));
          return updated;
        },
        saveDraftAsNew() {
          const { draft, designs } = get();
          const base = draft.name.trim();
          const taken = designs.some((d) => d.name === base);
          const name = base && taken ? `${base} copy`.slice(0, NAME_MAX) : base;
          return addNew({ ...draft, name });
        },
        renameDesign(id, name) {
          const clean = name.trim().slice(0, NAME_MAX);
          set((s) => ({
            designs: s.designs.map((d) =>
              d.id === id ? { ...d, name: clean, updatedAt: new Date().toISOString() } : d,
            ),
            draft: s.draft.designId === id ? { ...s.draft, name: clean } : s.draft,
          }));
        },
        duplicateDesign(id) {
          const d = get().designs.find((x) => x.id === id);
          if (!d) return null;
          if (isFull()) {
            fullMessage();
            return null;
          }
          const copy = create({
            params: d.params,
            name: `${designDisplayName(d)} copy`.slice(0, NAME_MAX),
            notes: d.notes,
            color: d.color,
            designId: null,
          });
          set((s) => {
            const i = s.designs.findIndex((x) => x.id === id);
            const next = [...s.designs];
            next.splice(i + 1, 0, copy);
            return { designs: next };
          });
          return copy;
        },
        deleteDesign(id) {
          set((s) => ({
            designs: s.designs.filter((d) => d.id !== id),
            draft: s.draft.designId === id ? { ...s.draft, designId: null } : s.draft,
          }));
        },
        restoreDesign(design, index) {
          const parsed = parseDesign(design);
          if (!parsed) return false;
          if (get().designs.some((d) => d.id === parsed.id)) return true;
          if (isFull()) {
            fullMessage();
            return false;
          }
          set((s) => {
            const next = [...s.designs];
            next.splice(Math.max(0, Math.min(index, next.length)), 0, parsed);
            return { designs: next };
          });
          return true;
        },
        importDesigns(list) {
          const incoming = parseDesigns(list);
          const current = get().designs;
          const known = [...current];
          const added: BinDesign[] = [];
          const idMap: Record<string, string> = {};
          let skipped = 0;
          let rejected = 0;
          for (const d of incoming) {
            const twin = known.find((c) => sameContent(c, d));
            if (twin) {
              idMap[d.id] = twin.id;
              skipped++;
              continue;
            }
            if (current.length + added.length >= MAX_DESIGNS) {
              rejected++;
              continue;
            }
            const clash = known.some((c) => c.id === d.id);
            const design = clash ? { ...d, id: createId('design_') } : d;
            idMap[d.id] = design.id;
            added.push(design);
            known.push(design);
          }
          if (added.length > 0) set((s) => ({ designs: [...added, ...s.designs] }));
          return { added: added.length, skipped, rejected, idMap };
        },
      };
    },
    {
      name: DESIGNS_STORAGE_KEY,
      version: 1,
      storage: splitStorage,
      partialize: (s) => ({ designs: s.designs, draft: s.draft }),
      merge: (persisted, current) => {
        const p = isRecord(persisted) ? persisted : {};
        const designs = parseDesigns(p.designs);
        const draft = sanitizeDraft(p.draft);
        // What is stored now: nothing needs writing until something changes.
        written.designs = designs;
        written.draft = draft;
        return { ...current, designs, draft };
      },
    },
  ),
);

let syncUsers = 0;
let stopSyncListener: (() => void) | null = null;

/** Apply another tab's saved designs (`raw` is the new stored value, or null if removed). */
export function applyDesignsFromStorage(raw: string | null): void {
  let incoming: BinDesign[];
  if (raw === null) incoming = [];
  else {
    const data = parseJson(raw);
    if (!isRecord(data)) return; // Unreadable: keep what this tab has.
    incoming = parseDesigns(data.designs);
  }
  const local = useDesignStore.getState().designs;
  if (failing.has(DESIGNS_STORAGE_KEY)) {
    // This tab has designs it couldn't store yet: keep them rather than lose them.
    const ids = new Set(incoming.map((d) => d.id));
    const unsaved = local.filter((d) => !ids.has(d.id));
    useDesignStore.setState({ designs: [...unsaved, ...incoming].slice(0, MAX_DESIGNS) });
    return;
  }
  // Already stored by the other tab: don't write it back. The draft is this
  // tab's own work in progress and is left alone (and not rewritten).
  written.designs = incoming;
  useDesignStore.setState({ designs: incoming });
}

/**
 * Keep designs in sync when another tab saves, renames or deletes one. Safe to
 * call more than once: the listener is shared and removed when the last
 * caller stops.
 */
export function startDesignSync(): () => void {
  if (typeof window === 'undefined') return () => {};
  syncUsers++;
  if (!stopSyncListener) {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== DESIGNS_STORAGE_KEY) return;
      applyDesignsFromStorage(e.newValue);
    };
    window.addEventListener('storage', onStorage);
    stopSyncListener = () => window.removeEventListener('storage', onStorage);
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    syncUsers--;
    if (syncUsers === 0) {
      stopSyncListener?.();
      stopSyncListener = null;
    }
  };
}
