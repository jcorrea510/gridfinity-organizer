/**
 * Saved bin designs and the bin designer's working draft.
 *
 * Designs persist in this browser (`gfo:v1:designs`) and are included in the
 * layout export file, so they can be backed up and moved between devices.
 * The draft persists too, so a half-finished design survives a reload.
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
import { MAX_DESIGNS, parseDesign, parseDesigns } from '@/lib/persistence/designs';
import { STORAGE_PREFIX } from '@/lib/persistence/repository';
import { safeStorage } from '@/lib/persistence/safeStorage';
import { isRecord } from '@/lib/persistence/validate';
import { createId } from '@/lib/utils/id';
import type { BinDesign } from '@/types/design';
import type { BinColorId } from '@/types/layout';

export const DESIGNS_STORAGE_KEY = `${STORAGE_PREFIX}designs`;
/** The draft lives under its own key so each tab can keep its own work in progress. */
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
  /** Save the draft: updates the design it came from, or creates a new one. */
  saveDraft(): BinDesign;
  /** Save the draft as a new design, keeping the original untouched. */
  saveDraftAsNew(): BinDesign;
  renameDesign(id: string, name: string): void;
  duplicateDesign(id: string): BinDesign | null;
  deleteDesign(id: string): void;
  /** Restore a deleted design (undo). */
  restoreDesign(design: BinDesign, index: number): void;
  /**
   * Merge imported designs. Designs already here (same content) are skipped;
   * an id clash with different content gets a new id. `idMap` maps each
   * imported id to the id it has here, so bins can be re-pointed.
   */
  importDesigns(list: readonly BinDesign[]): {
    added: number;
    skipped: number;
    idMap: Record<string, string>;
  };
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

function readJson(key: string): unknown {
  const raw = safeStorage.getItem(key);
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** Write only when the value changed, so other tabs aren't woken for nothing. */
function writeIfChanged(key: string, value: string): void {
  if (safeStorage.getItem(key) !== value) void safeStorage.setItem(key, value);
}

/** Designs and the draft are stored under separate keys (see above). */
const splitStorage: PersistStorage<Persisted> = {
  getItem: () => {
    const saved = readJson(DESIGNS_STORAGE_KEY);
    const draft = readJson(DESIGN_DRAFT_STORAGE_KEY);
    if (saved === null && draft === null) return null;
    const designs = isRecord(saved) ? saved.designs : [];
    return { state: { designs, draft } as Persisted, version: 1 };
  },
  setItem: (_name, value: StorageValue<Persisted>) => {
    writeIfChanged(
      DESIGNS_STORAGE_KEY,
      JSON.stringify({ version: value.version ?? 1, designs: value.state.designs }),
    );
    writeIfChanged(DESIGN_DRAFT_STORAGE_KEY, JSON.stringify(value.state.draft));
  },
  removeItem: () => {
    void safeStorage.removeItem(DESIGNS_STORAGE_KEY);
    void safeStorage.removeItem(DESIGN_DRAFT_STORAGE_KEY);
  },
};

export const useDesignStore = create<DesignState & DesignActions>()(
  persist(
    (set, get) => {
      const create = (draft: DesignDraft): BinDesign => {
        const now = new Date().toISOString();
        return {
          id: createId('design_'),
          name: draft.name.trim().slice(0, NAME_MAX),
          notes: draft.notes,
          color: draft.color,
          params: sanitizeBinParams(draft.params),
          createdAt: now,
          updatedAt: now,
        };
      };
      const addNew = (draft: DesignDraft): BinDesign => {
        const design = create(draft);
        set((s) => ({
          designs: [design, ...s.designs].slice(0, MAX_DESIGNS),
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
          if (!existing) return addNew(draft);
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
            return { designs: next.slice(0, MAX_DESIGNS) };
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
          if (!parsed) return;
          set((s) => {
            if (s.designs.some((d) => d.id === parsed.id)) return s;
            const next = [...s.designs];
            next.splice(Math.max(0, Math.min(index, next.length)), 0, parsed);
            return { designs: next.slice(0, MAX_DESIGNS) };
          });
        },
        importDesigns(list) {
          const incoming = parseDesigns(list);
          const current = get().designs;
          const known = [...current];
          const added: BinDesign[] = [];
          const idMap: Record<string, string> = {};
          let skipped = 0;
          for (const d of incoming) {
            const twin = known.find((c) => sameContent(c, d));
            if (twin) {
              idMap[d.id] = twin.id;
              skipped++;
              continue;
            }
            const clash = known.some((c) => c.id === d.id);
            const design = clash ? { ...d, id: createId('design_') } : d;
            idMap[d.id] = design.id;
            added.push(design);
            known.push(design);
          }
          if (added.length > 0) {
            set((s) => ({ designs: [...added, ...s.designs].slice(0, MAX_DESIGNS) }));
          }
          return { added: added.length, skipped, idMap };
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
        return { ...current, designs: parseDesigns(p.designs), draft: sanitizeDraft(p.draft) };
      },
    },
  ),
);

/** Keep designs in sync when another tab saves one. */
export function startDesignSync(): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key !== DESIGNS_STORAGE_KEY) return;
    const saved = readJson(DESIGNS_STORAGE_KEY);
    // The draft is per-tab work in progress and is left alone.
    useDesignStore.setState({ designs: parseDesigns(isRecord(saved) ? saved.designs : []) });
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
