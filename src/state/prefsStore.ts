/**
 * User preferences (persisted). These are per-browser view settings, not part
 * of any layout document.
 */
import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { DEFAULT_BIN_HEIGHT_UNITS, LIMITS, type SizePreset } from '@/config/gridfinity';
import type { LengthUnit, MeasurementMode, MeasurementPrefs } from '@/lib/gridfinity/measurement';
import { STORAGE_PREFIX } from '@/lib/persistence/repository';
import { clampInt } from '@/lib/utils/math';

export type ThemePreference = 'system' | 'light' | 'dark';
export type LeftPanelTab = 'library' | 'bins' | 'layout';

export interface PrefsState {
  theme: ThemePreference;
  measurementMode: MeasurementMode;
  lengthUnit: LengthUnit;
  showGrid: boolean;
  showRulers: boolean;
  showDimensions: boolean;
  /** Height (U) for newly added bins. */
  newBinHeight: number;
  /** Most recently used footprints, newest first. */
  recentSizes: SizePreset[];
  /** User-saved footprints shown alongside the built-in presets. */
  customPresets: SizePreset[];
  onboardingDismissed: boolean;
  leftTab: LeftPanelTab;
}

export interface PrefsActions {
  setPrefs(patch: Partial<PrefsState>): void;
  pushRecentSize(size: SizePreset): void;
  addCustomPreset(size: SizePreset): void;
  removeCustomPreset(size: SizePreset): void;
  resetPrefs(): void;
}

export const DEFAULT_PREFS: PrefsState = {
  theme: 'system',
  measurementMode: 'both',
  lengthUnit: 'mm',
  showGrid: true,
  showRulers: true,
  showDimensions: true,
  newBinHeight: DEFAULT_BIN_HEIGHT_UNITS,
  recentSizes: [],
  customPresets: [],
  onboardingDismissed: false,
  leftTab: 'library',
};

const MAX_RECENT = 6;
const MAX_CUSTOM = 24;

const sameSize = (a: SizePreset, b: SizePreset) => a.w === b.w && a.d === b.d;

/** localStorage wrapper that never throws (private mode, quota, disabled storage). */
const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return globalThis.localStorage?.getItem(name) ?? null;
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      globalThis.localStorage?.setItem(name, value);
    } catch {
      // Preferences are non-critical; ignore write failures.
    }
  },
  removeItem: (name) => {
    try {
      globalThis.localStorage?.removeItem(name);
    } catch {
      // ignore
    }
  },
};

function sanitizeSizes(value: unknown, max: number): SizePreset[] {
  if (!Array.isArray(value)) return [];
  const out: SizePreset[] = [];
  for (const v of value) {
    if (typeof v !== 'object' || v === null) continue;
    const w = clampInt((v as SizePreset).w, LIMITS.minBinUnits, LIMITS.maxBinUnits, 0);
    const d = clampInt((v as SizePreset).d, LIMITS.minBinUnits, LIMITS.maxBinUnits, 0);
    if (w > 0 && d > 0 && !out.some((s) => sameSize(s, { w, d }))) out.push({ w, d });
    if (out.length >= max) break;
  }
  return out;
}

/** Repair persisted preferences so a corrupted entry can never break the app. */
export function sanitizePrefs(raw: unknown): PrefsState {
  if (typeof raw !== 'object' || raw === null) return { ...DEFAULT_PREFS };
  const p = raw as Partial<Record<keyof PrefsState, unknown>>;
  const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
    typeof v === 'string' && (options as readonly string[]).includes(v) ? (v as T) : fallback;
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  return {
    theme: oneOf(p.theme, ['system', 'light', 'dark'], DEFAULT_PREFS.theme),
    measurementMode: oneOf(
      p.measurementMode,
      ['units', 'mm', 'both'],
      DEFAULT_PREFS.measurementMode,
    ),
    lengthUnit: oneOf(p.lengthUnit, ['mm', 'in'], DEFAULT_PREFS.lengthUnit),
    showGrid: bool(p.showGrid, DEFAULT_PREFS.showGrid),
    showRulers: bool(p.showRulers, DEFAULT_PREFS.showRulers),
    showDimensions: bool(p.showDimensions, DEFAULT_PREFS.showDimensions),
    newBinHeight: clampInt(
      p.newBinHeight,
      LIMITS.minBinHeightUnits,
      LIMITS.maxBinHeightUnits,
      DEFAULT_PREFS.newBinHeight,
    ),
    recentSizes: sanitizeSizes(p.recentSizes, MAX_RECENT),
    customPresets: sanitizeSizes(p.customPresets, MAX_CUSTOM),
    onboardingDismissed: bool(p.onboardingDismissed, DEFAULT_PREFS.onboardingDismissed),
    leftTab: oneOf(p.leftTab, ['library', 'bins', 'layout'], DEFAULT_PREFS.leftTab),
  };
}

export const PREFS_STORAGE_KEY = `${STORAGE_PREFIX}prefs`;

export const usePrefsStore = create<PrefsState & PrefsActions>()(
  persist(
    (set, get) => ({
      ...DEFAULT_PREFS,
      setPrefs(patch) {
        set(patch);
      },
      pushRecentSize(size) {
        const next = [size, ...get().recentSizes.filter((s) => !sameSize(s, size))].slice(
          0,
          MAX_RECENT,
        );
        set({ recentSizes: next });
      },
      addCustomPreset(size) {
        const list = get().customPresets;
        if (list.some((s) => sameSize(s, size))) return;
        set({ customPresets: [...list, size].slice(-MAX_CUSTOM) });
      },
      removeCustomPreset(size) {
        set({ customPresets: get().customPresets.filter((s) => !sameSize(s, size)) });
      },
      resetPrefs() {
        set({ ...DEFAULT_PREFS });
      },
    }),
    {
      name: PREFS_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => {
        const {
          setPrefs: _a,
          pushRecentSize: _b,
          addCustomPreset: _c,
          removeCustomPreset: _d,
          resetPrefs: _e,
          ...rest
        } = s;
        return rest;
      },
      merge: (persisted, current) => ({ ...current, ...sanitizePrefs(persisted) }),
    },
  ),
);

export function useMeasurementPrefs(): MeasurementPrefs {
  const mode = usePrefsStore((s) => s.measurementMode);
  const lengthUnit = usePrefsStore((s) => s.lengthUnit);
  return useMemo(() => ({ mode, lengthUnit }), [mode, lengthUnit]);
}

export function getMeasurementPrefs(): MeasurementPrefs {
  const s = usePrefsStore.getState();
  return { mode: s.measurementMode, lengthUnit: s.lengthUnit };
}
