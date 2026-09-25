/**
 * Generic undo/redo history.
 *
 * The history stores *snapshots* of the previous states (the store keeps the
 * present value separately). Because layouts are immutable and edits share
 * structure (unchanged bins keep their identity), snapshots are cheap.
 *
 * Coalescing: consecutive edits with the same `coalesceKey` inside
 * `coalesceWindowMs` collapse into a single undo step — e.g. typing a bin name
 * character by character undoes as one change.
 */

export interface History<T> {
  past: T[];
  future: T[];
  /** Key of the most recent recorded edit, used for coalescing. */
  lastKey: string | null;
  /** Timestamp (ms) of the most recent recorded edit. */
  lastAt: number;
}

export interface RecordOptions {
  coalesceKey?: string | null;
  now?: number;
  coalesceWindowMs?: number;
  limit?: number;
}

export const DEFAULT_HISTORY_LIMIT = 200;
export const DEFAULT_COALESCE_WINDOW_MS = 1000;

export function createHistory<T>(): History<T> {
  return { past: [], future: [], lastKey: null, lastAt: 0 };
}

/**
 * Record that the present value is about to change. `previous` is the value
 * before the edit. Clears the redo stack.
 */
export function record<T>(
  history: History<T>,
  previous: T,
  options: RecordOptions = {},
): History<T> {
  const now = options.now ?? Date.now();
  const key = options.coalesceKey ?? null;
  const windowMs = options.coalesceWindowMs ?? DEFAULT_COALESCE_WINDOW_MS;
  const limit = Math.max(1, options.limit ?? DEFAULT_HISTORY_LIMIT);

  const coalesce =
    key !== null &&
    key === history.lastKey &&
    now - history.lastAt <= windowMs &&
    history.past.length > 0;

  if (coalesce) {
    return { ...history, future: [], lastAt: now };
  }

  const past = [...history.past, previous];
  if (past.length > limit) past.splice(0, past.length - limit);
  return { past, future: [], lastKey: key, lastAt: now };
}

export interface HistoryStep<T> {
  history: History<T>;
  value: T;
}

/** Step back. Returns null when there is nothing to undo. */
export function undo<T>(history: History<T>, present: T): HistoryStep<T> | null {
  if (history.past.length === 0) return null;
  const past = history.past.slice(0, -1);
  const value = history.past[history.past.length - 1] as T;
  return {
    value,
    history: { past, future: [present, ...history.future], lastKey: null, lastAt: 0 },
  };
}

/** Step forward. Returns null when there is nothing to redo. */
export function redo<T>(history: History<T>, present: T): HistoryStep<T> | null {
  if (history.future.length === 0) return null;
  const [value, ...future] = history.future as [T, ...T[]];
  return {
    value,
    history: { past: [...history.past, present], future, lastKey: null, lastAt: 0 },
  };
}

export function canUndo<T>(history: History<T> | undefined): boolean {
  return !!history && history.past.length > 0;
}

export function canRedo<T>(history: History<T> | undefined): boolean {
  return !!history && history.future.length > 0;
}

/** Break coalescing so the next edit always creates a new undo step. */
export function seal<T>(history: History<T>): History<T> {
  return history.lastKey === null ? history : { ...history, lastKey: null };
}
