import { describe, expect, it } from 'vitest';
import { canRedo, canUndo, createHistory, record, redo, seal, undo } from '@/lib/history/history';

describe('history', () => {
  it('undoes and redoes in order', () => {
    let h = createHistory<number>();
    let present = 0;
    for (const next of [1, 2, 3]) {
      h = record(h, present, { now: next * 10_000 });
      present = next;
    }
    expect(canUndo(h)).toBe(true);
    expect(canRedo(h)).toBe(false);

    let step = undo(h, present)!;
    expect(step.value).toBe(2);
    h = step.history;
    present = step.value;
    step = undo(h, present)!;
    expect(step.value).toBe(1);
    h = step.history;
    present = step.value;
    expect(canRedo(h)).toBe(true);

    step = redo(h, present)!;
    expect(step.value).toBe(2);
    h = step.history;
    present = step.value;
    step = redo(h, present)!;
    expect(step.value).toBe(3);
    expect(redo(step.history, step.value)).toBeNull();
  });

  it('clears the redo stack on a new edit', () => {
    let h = record(createHistory<string>(), 'a', { now: 0 });
    const step = undo(h, 'b')!;
    h = record(step.history, step.value, { now: 5000 });
    expect(canRedo(h)).toBe(false);
  });

  it('returns null when there is nothing to undo', () => {
    expect(undo(createHistory<number>(), 1)).toBeNull();
    expect(redo(createHistory<number>(), 1)).toBeNull();
  });

  it('coalesces rapid edits with the same key', () => {
    let h = createHistory<string>();
    h = record(h, '', { coalesceKey: 'name', now: 0 });
    h = record(h, 'M', { coalesceKey: 'name', now: 200 });
    h = record(h, 'M3', { coalesceKey: 'name', now: 400 });
    expect(h.past).toEqual(['']);
    // Different key or long pause starts a new step.
    h = record(h, 'M3 S', { coalesceKey: 'contents', now: 600 });
    h = record(h, 'x', { coalesceKey: 'contents', now: 5000 });
    expect(h.past).toEqual(['', 'M3 S', 'x']);
  });

  it('seal() breaks coalescing', () => {
    let h = record(createHistory<string>(), 'a', { coalesceKey: 'k', now: 0 });
    h = seal(h);
    h = record(h, 'b', { coalesceKey: 'k', now: 10 });
    expect(h.past).toEqual(['a', 'b']);
  });

  it('caps the history length', () => {
    let h = createHistory<number>();
    for (let i = 0; i < 20; i++) h = record(h, i, { limit: 5, now: i * 10_000 });
    expect(h.past).toEqual([15, 16, 17, 18, 19]);
  });
});
