/**
 * Transient pointer-interaction state for the canvas (drag, marquee, placing
 * a new bin from the library). Updated at pointer-move frequency, so only the
 * small overlay components subscribe to it.
 */
import { create } from 'zustand';
import type { WorldRect } from '@/lib/canvas/coords';
import type { Point } from '@/lib/geometry/rect';

export type Interaction =
  | { kind: 'idle' }
  | {
      kind: 'drag-bins';
      ids: string[];
      /** Snapped translation in cells. */
      cells: Point;
      /** Raw pointer translation in world px (for free, un-snapped preview). */
      world: Point;
      valid: boolean;
      /** Message explaining why the target is invalid. */
      reason: string | null;
    }
  | { kind: 'marquee'; rect: WorldRect; additive: boolean }
  | {
      kind: 'place-new';
      w: number;
      d: number;
      /** Target cell of the new bin's top-left corner, or null when off-canvas. */
      cell: Point | null;
      valid: boolean;
    };

interface InteractionState {
  interaction: Interaction;
  set(interaction: Interaction): void;
  reset(): void;
}

export const IDLE: Interaction = { kind: 'idle' };

export const useInteractionStore = create<InteractionState>()((set) => ({
  interaction: IDLE,
  set(interaction) {
    set({ interaction });
  },
  reset() {
    set({ interaction: IDLE });
  },
}));
