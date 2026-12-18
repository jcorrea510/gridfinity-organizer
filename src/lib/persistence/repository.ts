/**
 * Layout persistence.
 *
 * `LayoutRepository` is the only interface the app uses to load and save
 * layouts. Today it is backed by the browser's localStorage; a cloud backend
 * (REST, Supabase, Firebase, …) can implement the same async interface without
 * touching the UI or state code.
 *
 * Storage layout (localStorage):
 *   gfo:v1:index            → { version, order: string[], activeId }
 *   gfo:v1:layout:<id>      → Layout JSON (one key per layout, so saving an
 *                             edit rewrites only that layout)
 *   gfo:v1:backup:<time>    → raw copies of entries that failed validation
 */
import { isRecord, parseLayout } from '@/lib/persistence/validate';
import type { Layout } from '@/types/layout';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  keys(): string[];
}

export interface RecoveredEntry {
  key: string;
  reason: string;
}

export interface LoadResult {
  layouts: Layout[];
  activeId: string | null;
  /** Entries that were corrupted and could not be restored (backed up when possible). */
  recovered: RecoveredEntry[];
  /** Number of layouts that loaded but needed repairs. */
  repairedCount: number;
}

export interface LayoutRepository {
  load(): Promise<LoadResult>;
  saveLayout(layout: Layout): Promise<void>;
  deleteLayout(id: string): Promise<void>;
  saveIndex(order: readonly string[], activeId: string | null): Promise<void>;
  /** Remove all application data. */
  clear(): Promise<void>;
}

export class StorageWriteError extends Error {
  readonly quotaExceeded: boolean;
  constructor(message: string, quotaExceeded: boolean) {
    super(message);
    this.name = 'StorageWriteError';
    this.quotaExceeded = quotaExceeded;
  }
}

export const STORAGE_PREFIX = 'gfo:v1:';
const INDEX_KEY = `${STORAGE_PREFIX}index`;
const LAYOUT_PREFIX = `${STORAGE_PREFIX}layout:`;
export const BACKUP_PREFIX = `${STORAGE_PREFIX}backup:`;

/**
 * Storage key for a raw backup of a damaged entry, e.g.
 * `gfo:v1:backup:1700000000000:designs` for `gfo:v1:designs`.
 */
export function backupKey(key: string, now = Date.now()): string {
  const name = key.startsWith(STORAGE_PREFIX) ? key.slice(STORAGE_PREFIX.length) : key;
  return `${BACKUP_PREFIX}${now}:${name}`;
}

/** True for the errors browsers throw when localStorage is full. */
export function isQuotaError(e: unknown): boolean {
  if (!(e instanceof DOMException) && !(e instanceof Error)) return false;
  const name = (e as { name?: string }).name ?? '';
  const code = (e as { code?: number }).code;
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014
  );
}

/** Wrap `window.localStorage`, tolerating browsers where it is unavailable. */
export function browserStorage(): KeyValueStorage {
  let ls: Storage | null;
  try {
    ls = globalThis.localStorage ?? null;
    // Safari private mode historically threw on setItem; probe once.
    const probe = `${STORAGE_PREFIX}probe`;
    ls?.setItem(probe, '1');
    ls?.removeItem(probe);
  } catch {
    ls = null;
  }
  if (!ls) return memoryStorage();
  const storage = ls;
  return {
    getItem: (k) => storage.getItem(k),
    setItem: (k, v) => storage.setItem(k, v),
    removeItem: (k) => storage.removeItem(k),
    keys: () => {
      const out: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k !== null) out.push(k);
      }
      return out;
    },
  };
}

/** In-memory storage (tests, or when localStorage is unavailable). */
export function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
    keys: () => [...map.keys()],
  };
}

export class LocalLayoutRepository implements LayoutRepository {
  private readonly storage: KeyValueStorage;

  constructor(storage: KeyValueStorage) {
    this.storage = storage;
  }

  private write(key: string, value: string): void {
    try {
      this.storage.setItem(key, value);
    } catch (e) {
      const quota = isQuotaError(e);
      throw new StorageWriteError(
        quota
          ? 'Browser storage is full. Export your layouts and delete some to free space.'
          : 'Your browser refused to save data.',
        quota,
      );
    }
  }

  private backup(key: string, raw: string): void {
    try {
      this.storage.setItem(backupKey(key), raw);
    } catch {
      // Best effort only — never block loading because a backup failed.
    }
  }

  async load(): Promise<LoadResult> {
    const recovered: RecoveredEntry[] = [];
    let repairedCount = 0;

    // Index
    let order: string[] = [];
    let activeId: string | null = null;
    const indexRaw = this.safeGet(INDEX_KEY);
    if (indexRaw !== null) {
      try {
        const parsed: unknown = JSON.parse(indexRaw);
        if (isRecord(parsed) && Array.isArray(parsed.order)) {
          order = parsed.order.filter((x): x is string => typeof x === 'string');
          activeId = typeof parsed.activeId === 'string' ? parsed.activeId : null;
        } else {
          throw new Error('bad index');
        }
      } catch {
        recovered.push({
          key: INDEX_KEY,
          reason: 'Layout order could not be read and was rebuilt.',
        });
        this.backup(INDEX_KEY, indexRaw);
      }
    }

    // Layouts
    const byId = new Map<string, Layout>();
    for (const key of this.storage.keys()) {
      if (!key.startsWith(LAYOUT_PREFIX)) continue;
      const raw = this.safeGet(key);
      if (raw === null) continue;
      let data: unknown;
      try {
        data = JSON.parse(raw);
      } catch {
        recovered.push({ key, reason: 'A saved layout was corrupted and could not be restored.' });
        this.backup(key, raw);
        this.safeRemove(key);
        continue;
      }
      const result = parseLayout(data, key);
      if (!result.layout) {
        recovered.push({ key, reason: 'A saved layout was invalid and could not be restored.' });
        this.backup(key, raw);
        this.safeRemove(key);
        continue;
      }
      if (result.issues.length > 0) repairedCount++;
      const idFromKey = key.slice(LAYOUT_PREFIX.length);
      const layout =
        result.layout.id === idFromKey ? result.layout : { ...result.layout, id: idFromKey };
      byId.set(layout.id, layout);
    }

    // Order: index order first, then any layouts missing from the index
    // (e.g. index lost) sorted by creation time.
    const ordered: Layout[] = [];
    for (const id of order) {
      const l = byId.get(id);
      if (l) {
        ordered.push(l);
        byId.delete(id);
      }
    }
    const rest = [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    ordered.push(...rest);

    if (!ordered.some((l) => l.id === activeId)) activeId = ordered[0]?.id ?? null;
    return { layouts: ordered, activeId, recovered, repairedCount };
  }

  async saveLayout(layout: Layout): Promise<void> {
    this.write(`${LAYOUT_PREFIX}${layout.id}`, JSON.stringify(layout));
  }

  async deleteLayout(id: string): Promise<void> {
    this.safeRemove(`${LAYOUT_PREFIX}${id}`);
  }

  async saveIndex(order: readonly string[], activeId: string | null): Promise<void> {
    this.write(INDEX_KEY, JSON.stringify({ version: 1, order, activeId }));
  }

  async clear(): Promise<void> {
    for (const key of this.storage.keys()) {
      if (key.startsWith(STORAGE_PREFIX)) this.safeRemove(key);
    }
  }

  private safeGet(key: string): string | null {
    try {
      return this.storage.getItem(key);
    } catch {
      return null;
    }
  }

  private safeRemove(key: string): void {
    try {
      this.storage.removeItem(key);
    } catch {
      // ignore
    }
  }
}
