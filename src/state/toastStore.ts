/**
 * Toast notifications and screen-reader announcements.
 */
import { create } from 'zustand';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface Toast {
  id: number;
  title: string;
  description?: string;
  tone: ToastTone;
  action?: ToastAction;
  /** Auto-dismiss delay (ms). 0 keeps the toast until dismissed. */
  duration: number;
}

interface ToastState {
  toasts: Toast[];
  /** Latest polite announcement for assistive technology. */
  announcement: { id: number; message: string };
  push(
    toast: Omit<Toast, 'id' | 'duration' | 'tone'> & Partial<Pick<Toast, 'duration' | 'tone'>>,
  ): number;
  dismiss(id: number): void;
  announce(message: string): void;
}

let nextId = 1;
const MAX_TOASTS = 4;

export const useToastStore = create<ToastState>()((set, get) => ({
  toasts: [],
  announcement: { id: 0, message: '' },
  push(toast) {
    const id = nextId++;
    const tone = toast.tone ?? 'info';
    const duration = toast.duration ?? (tone === 'error' ? 7000 : toast.action ? 6000 : 3500);
    // Collapse identical consecutive messages (e.g. repeated blocked moves).
    const existing = get().toasts.filter(
      (t) => !(t.title === toast.title && t.description === toast.description),
    );
    set({ toasts: [...existing, { ...toast, id, tone, duration }].slice(-MAX_TOASTS) });
    get().announce([toast.title, toast.description].filter(Boolean).join('. '));
    return id;
  },
  dismiss(id) {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
  announce(message) {
    set({ announcement: { id: get().announcement.id + 1, message } });
  },
}));

export const toast = {
  info: (title: string, description?: string, action?: ToastAction) =>
    useToastStore.getState().push({ title, description, tone: 'info', action }),
  success: (title: string, description?: string, action?: ToastAction) =>
    useToastStore.getState().push({ title, description, tone: 'success', action }),
  warning: (title: string, description?: string, action?: ToastAction) =>
    useToastStore.getState().push({ title, description, tone: 'warning', action }),
  error: (title: string, description?: string, action?: ToastAction) =>
    useToastStore.getState().push({ title, description, tone: 'error', action }),
};

export function announce(message: string): void {
  useToastStore.getState().announce(message);
}
