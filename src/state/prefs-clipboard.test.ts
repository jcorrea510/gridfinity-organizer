import { describe, expect, it } from 'vitest';
import { createBin } from '@/lib/layout/factory';
import { parseClipboard, serializeClipboard } from '@/state/commands';
import { DEFAULT_PREFS, sanitizePrefs } from '@/state/prefsStore';

describe('preferences sanitisation', () => {
  it('falls back to defaults for garbage', () => {
    expect(sanitizePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(sanitizePrefs('x')).toEqual(DEFAULT_PREFS);
  });

  it('keeps valid values and repairs invalid ones', () => {
    const p = sanitizePrefs({
      theme: 'dark',
      measurementMode: 'furlongs',
      newBinHeight: 500,
      recentSizes: [{ w: 2, d: 3 }, { w: 2, d: 3 }, { w: 'x', d: 1 }, null],
      onboardingDismissed: true,
    });
    expect(p.theme).toBe('dark');
    expect(p.measurementMode).toBe('both');
    expect(p.newBinHeight).toBe(24);
    expect(p.recentSizes).toEqual([{ w: 2, d: 3 }]);
    expect(p.onboardingDismissed).toBe(true);
  });

  it('keeps the workspace and repairs unknown ones', () => {
    expect(sanitizePrefs({ workspace: 'designer' }).workspace).toBe('designer');
    expect(sanitizePrefs({ workspace: 'kitchen' }).workspace).toBe('layout');
    expect(DEFAULT_PREFS.workspace).toBe('layout');
  });
});

describe('clipboard payloads', () => {
  it('round-trips bins through text', () => {
    const bins = [createBin({ name: 'M3', x: 3, y: 2, w: 2, d: 1, tags: ['a'] })];
    const parsed = parseClipboard(serializeClipboard(bins));
    expect(parsed).toHaveLength(1);
    expect(parsed![0]).toMatchObject({ name: 'M3', x: 3, y: 2, w: 2, d: 1, tags: ['a'] });
  });

  it('keeps the saved design a bin was placed from', () => {
    const bins = [createBin({ w: 2, d: 1, designId: 'design_x' }), createBin({ x: 2 })];
    const parsed = parseClipboard(serializeClipboard(bins))!;
    expect(parsed[0]!.designId).toBe('design_x');
    expect(parsed[1]).not.toHaveProperty('designId');
  });

  it('ignores unrelated clipboard text', () => {
    expect(parseClipboard('hello')).toBeNull();
    expect(parseClipboard('{"type":"gridfinity-organizer/bins"')).toBeNull();
    expect(parseClipboard('{"type":"gridfinity-organizer/bins","bins":"x"}')).toBeNull();
  });
});
